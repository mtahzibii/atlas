BEGIN;
ALTER TABLE "Customer" ADD COLUMN abbreviation TEXT NOT NULL DEFAULT '', ADD COLUMN address TEXT NOT NULL DEFAULT '', ADD COLUMN activity TEXT NOT NULL DEFAULT '', ADD COLUMN website TEXT NOT NULL DEFAULT '', ADD COLUMN "logoData" TEXT NOT NULL DEFAULT '';
CREATE SEQUENCE atlas_customer_code_seq;
CREATE FUNCTION atlas_allocate_customer_code() RETURNS text LANGUAGE plpgsql AS $$ DECLARE candidate text; sequence_text text; BEGIN LOOP sequence_text:=nextval('atlas_customer_code_seq')::text; candidate:='CUST-'||lpad(sequence_text,greatest(6,length(sequence_text)),'0'); EXIT WHEN NOT EXISTS(SELECT 1 FROM "Customer" WHERE code=candidate); END LOOP; RETURN candidate; END; $$;
UPDATE "Customer" SET code=atlas_allocate_customer_code() WHERE code IS NULL OR btrim(code)='';
CREATE FUNCTION atlas_guard_customer_code() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TG_OP='INSERT' THEN NEW.code:=atlas_allocate_customer_code(); ELSIF NEW.code IS DISTINCT FROM OLD.code THEN RAISE EXCEPTION 'Customer code is system assigned and immutable'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER "Customer_system_code" BEFORE INSERT OR UPDATE ON "Customer" FOR EACH ROW EXECUTE FUNCTION atlas_guard_customer_code();
ALTER TABLE "WorkflowStep" ADD COLUMN "completionMode" TEXT NOT NULL DEFAULT 'REVIEW';
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_completion_mode" CHECK ("completionMode" IN ('REVIEW','DIRECT') AND ("completionMode"<>'DIRECT' OR status='APPROVED'));
ALTER TABLE "WorkflowStep" DROP CONSTRAINT "WorkflowStep_state";
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_state" CHECK (revision>=0 AND attempt>=0 AND position>=0 AND jsonb_typeof(definition)='object' AND definition->>'key'=key AND status IN ('NOT_STARTED','IN_PROGRESS','PENDING_APPROVAL','APPROVED','FAILED','SKIPPED') AND (status<>'NOT_STARTED' OR (attempt=0 AND "performedById" IS NULL AND "startedAt" IS NULL)) AND (status NOT IN ('IN_PROGRESS','PENDING_APPROVAL','APPROVED','FAILED') OR (attempt>0 AND "performedById" IS NOT NULL AND "startedAt" IS NOT NULL)) AND (status NOT IN ('PENDING_APPROVAL','APPROVED') OR "submittedAt" IS NOT NULL) AND (status<>'APPROVED' OR ((("completionMode"='REVIEW' AND "approvedById" IS NOT NULL AND "approvedById"<>"performedById") OR ("completionMode"='DIRECT' AND "approvedById" IS NULL)) AND "endedAt" IS NOT NULL AND evidence IS NOT NULL)) AND (status<>'SKIPPED' OR (key NOT IN ('ORDER','PARTS','FINAL') AND "endedAt" IS NOT NULL)));
CREATE OR REPLACE FUNCTION atlas_guard_workflow_step() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Workflow history is immutable'; END IF;
 IF NEW."completionMode" IS DISTINCT FROM OLD."completionMode" AND NOT (OLD.status='PENDING_APPROVAL' AND NEW.status='APPROVED' AND OLD."completionMode"='REVIEW' AND NEW."completionMode"='DIRECT' AND NEW."approvedById" IS NULL) THEN RAISE EXCEPTION 'Invalid completion mode change'; END IF;
 IF NEW.id<>OLD.id OR NEW."runId"<>OLD."runId" OR NEW.key<>OLD.key OR NEW.position<>OLD.position OR NEW.definition IS DISTINCT FROM OLD.definition THEN RAISE EXCEPTION 'Workflow definition is immutable'; END IF;
 IF OLD.status IN ('APPROVED','SKIPPED') OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Workflow revision or terminal state is immutable'; END IF;
 IF NEW.status='IN_PROGRESS' AND OLD.status IN ('NOT_STARTED','FAILED') THEN
  IF NEW.attempt<>OLD.attempt+1 THEN RAISE EXCEPTION 'Workflow retry must start a new attempt'; END IF;
 ELSIF NEW.attempt<>OLD.attempt OR NOT ((OLD.status='IN_PROGRESS' AND NEW.status IN ('IN_PROGRESS','PENDING_APPROVAL','FAILED','SKIPPED')) OR (OLD.status='PENDING_APPROVAL' AND NEW.status IN ('APPROVED','FAILED','SKIPPED')) OR (OLD.status IN ('NOT_STARTED','FAILED') AND NEW.status='SKIPPED')) THEN RAISE EXCEPTION 'Invalid workflow transition'; END IF;
 IF EXISTS (SELECT 1 FROM "WorkflowRun" r JOIN "WorkflowRun" newer ON newer."unitId"=r."unitId" AND newer.cycle>r.cycle WHERE r.id=NEW."runId") THEN RAISE EXCEPTION 'Archived workflow cannot change'; END IF;
 RETURN NEW;
END; $$;

INSERT INTO "ProductionPurpose" (id,code,name,"requiresCustomer",active,"updatedAt") VALUES (gen_random_uuid()::text,'INTERNAL_USE','استفاده داخلی',false,true,CURRENT_TIMESTAMP) ON CONFLICT (code) DO NOTHING;
COMMIT;
