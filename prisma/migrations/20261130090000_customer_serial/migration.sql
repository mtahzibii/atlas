ALTER TABLE "ProductionUnit" ADD COLUMN "customerSerial" TEXT;
CREATE UNIQUE INDEX "ProductionUnit_customerSerial_key" ON "ProductionUnit"("customerSerial");

-- Reopening an approved step preserves its attempt and immutable event/document history.
CREATE OR REPLACE FUNCTION atlas_guard_workflow_step() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Workflow history is immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW."runId"<>OLD."runId" OR NEW.key<>OLD.key OR NEW.position<>OLD.position OR NEW.definition IS DISTINCT FROM OLD.definition THEN RAISE EXCEPTION 'Workflow definition is immutable'; END IF;
 IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Invalid workflow revision'; END IF;
 IF EXISTS (SELECT 1 FROM "WorkflowRun" r JOIN "WorkflowRun" newer ON newer."unitId"=r."unitId" AND newer.cycle>r.cycle WHERE r.id=NEW."runId") THEN RAISE EXCEPTION 'Archived workflow cannot change'; END IF;
 IF OLD.status='APPROVED' AND NEW.status='FAILED' AND NEW.attempt=OLD.attempt AND NEW."completionMode"='REVIEW' THEN RETURN NEW; END IF;
 IF NEW."completionMode" IS DISTINCT FROM OLD."completionMode" AND NOT (OLD.status='PENDING_APPROVAL' AND NEW.status='APPROVED' AND OLD."completionMode"='REVIEW' AND NEW."completionMode"='DIRECT' AND NEW."approvedById" IS NULL) THEN RAISE EXCEPTION 'Invalid completion mode change'; END IF;
 IF OLD.status IN ('APPROVED','SKIPPED') THEN RAISE EXCEPTION 'Workflow terminal state is immutable'; END IF;
 IF NEW.status='IN_PROGRESS' AND OLD.status IN ('NOT_STARTED','FAILED') THEN
  IF NEW.attempt<>OLD.attempt+1 THEN RAISE EXCEPTION 'Workflow retry must start a new attempt'; END IF;
 ELSIF NEW.attempt<>OLD.attempt OR NOT ((OLD.status='IN_PROGRESS' AND NEW.status IN ('IN_PROGRESS','PENDING_APPROVAL','FAILED','SKIPPED')) OR (OLD.status='PENDING_APPROVAL' AND NEW.status IN ('APPROVED','FAILED','SKIPPED')) OR (OLD.status IN ('NOT_STARTED','FAILED') AND NEW.status='SKIPPED')) THEN RAISE EXCEPTION 'Invalid workflow transition'; END IF;
 RETURN NEW;
END; $$;
