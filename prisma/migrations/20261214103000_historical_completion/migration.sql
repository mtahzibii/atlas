BEGIN;
-- Imported records may lack delivery dates and individual stage signatures.
ALTER TABLE "ProductionUnit" DROP CONSTRAINT "ProductionUnit_state", ADD CONSTRAINT "ProductionUnit_state" CHECK (((status = ANY (ARRAY['WAITING'::text, 'IN_PRODUCTION'::text, 'PAUSED'::text, 'CANCELLED'::text, 'WAREHOUSE'::text, 'DELIVERED'::text, 'RETURNED'::text])) AND ("unitType" = ANY (ARRAY['DPE'::text, 'DAE'::text])) AND ("identifierSequence" > 0) AND ("identifierYear" > 0) AND (ordinal >= 0) AND (revision >= 0) AND ("expansionCounter" >= 0) AND ((("parentId" IS NULL) AND ("expansionNumber" IS NULL)) OR (("parentId" IS NOT NULL) AND ("expansionNumber" > 0))) AND (("unitType" <> 'DPE'::text) OR ("parentId" IS NULL)) AND ((status <> 'DELIVERED'::text) OR (("customerId" IS NOT NULL) AND ("deliveredAt" IS NOT NULL OR "productSnapshot" @> '{"legacy":true}'::jsonb))) AND ((status <> 'RETURNED'::text) OR ("returnedAt" IS NOT NULL)) AND ((status <> 'IN_PRODUCTION'::text) OR ("productionStartedAt" IS NOT NULL))));
ALTER TABLE "WorkflowStep" DROP CONSTRAINT "WorkflowStep_state", ADD CONSTRAINT "WorkflowStep_state" CHECK (("completionMode" <> 'HISTORICAL' AND (((revision >= 0) AND (attempt >= 0) AND ("position" >= 0) AND (jsonb_typeof(definition) = 'object'::text) AND ((definition ->> 'key'::text) = key) AND (status = ANY (ARRAY['NOT_STARTED'::text, 'IN_PROGRESS'::text, 'PENDING_APPROVAL'::text, 'APPROVED'::text, 'FAILED'::text, 'SKIPPED'::text])) AND ((status <> 'NOT_STARTED'::text) OR ((attempt = 0) AND ("performedById" IS NULL) AND ("startedAt" IS NULL))) AND ((status <> ALL (ARRAY['IN_PROGRESS'::text, 'PENDING_APPROVAL'::text, 'APPROVED'::text, 'FAILED'::text])) OR ((attempt > 0) AND ("performedById" IS NOT NULL) AND ("startedAt" IS NOT NULL))) AND ((status <> ALL (ARRAY['PENDING_APPROVAL'::text, 'APPROVED'::text])) OR ("submittedAt" IS NOT NULL)) AND ((status <> 'APPROVED'::text) OR (((("completionMode" = 'REVIEW'::text) AND ("approvedById" IS NOT NULL) AND ("approvedById" <> "performedById")) OR (("completionMode" = 'DIRECT'::text) AND ("approvedById" IS NULL))) AND ("endedAt" IS NOT NULL) AND (evidence IS NOT NULL))) AND ((status <> 'SKIPPED'::text) OR ((key <> ALL (ARRAY['ORDER'::text, 'PARTS'::text, 'FINAL'::text])) AND ("endedAt" IS NOT NULL)))))) OR ("completionMode"='HISTORICAL' AND status='APPROVED' AND attempt=1 AND revision>=0 AND position>=0 AND definition->>'key'=key AND "performedById" IS NULL AND "approvedById" IS NULL AND "startedAt" IS NULL AND "submittedAt" IS NULL AND evidence='LOM_IMPORT' AND evidence IS NOT NULL));
ALTER TABLE "WorkflowStep" DROP CONSTRAINT "WorkflowStep_completion_mode", ADD CONSTRAINT "WorkflowStep_completion_mode" CHECK (("completionMode" <> 'HISTORICAL' AND ((("completionMode" = ANY (ARRAY['REVIEW'::text, 'DIRECT'::text])) AND (("completionMode" <> 'DIRECT'::text) OR (status = 'APPROVED'::text))))) OR ("completionMode"='HISTORICAL' AND status='APPROVED' AND attempt=1 AND revision>=0 AND position>=0 AND definition->>'key'=key AND "performedById" IS NULL AND "approvedById" IS NULL AND "startedAt" IS NULL AND "submittedAt" IS NULL AND evidence='LOM_IMPORT' AND evidence IS NOT NULL));
CREATE OR REPLACE FUNCTION public.atlas_check_unit_parent()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$ DECLARE current_unit "ProductionUnit"%ROWTYPE; parent_unit "ProductionUnit"%ROWTYPE; purpose_code TEXT; BEGIN
 SELECT * INTO current_unit FROM "ProductionUnit" WHERE id=NEW.id;
 IF current_unit."parentId" IS NOT NULL THEN
  SELECT * INTO parent_unit FROM "ProductionUnit" WHERE id=current_unit."parentId";
  IF parent_unit."unitType"<>'DPE' OR current_unit."unitType"<>'DAE' OR parent_unit."customerId" IS DISTINCT FROM current_unit."customerId" THEN RAISE EXCEPTION 'DAE parent must be a DPE for the same customer'; END IF;
 ELSIF current_unit."unitType"='DAE' THEN
  SELECT code INTO purpose_code FROM "ProductionPurpose" WHERE id=current_unit."purposeId";
  IF purpose_code<>'PREPRODUCTION' OR current_unit."customerId" IS NOT NULL OR (current_unit.status IN ('WAREHOUSE','DELIVERED') AND NOT (current_unit.status='WAREHOUSE' AND current_unit."productSnapshot" @> '{"legacy":true}'::jsonb)) THEN RAISE EXCEPTION 'Unparented DAE is restricted to preproduction'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM "ProductionUnit" child WHERE child."parentId"=current_unit.id AND child."customerId" IS DISTINCT FROM current_unit."customerId") THEN RAISE EXCEPTION 'DPE and DAE customers must match'; END IF;
 RETURN NULL;
END; $function$
;
CREATE OR REPLACE FUNCTION public.atlas_guard_workflow_upload()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$ DECLARE s "WorkflowStep"%ROWTYPE; BEGIN
 SELECT * INTO s FROM "WorkflowStep" WHERE id=NEW."stepId";
 IF s."completionMode"='HISTORICAL' AND s.attempt=NEW.attempt AND s.key<>'ORDER' AND EXISTS (
 SELECT 1 FROM "WorkflowRun" r JOIN "ProductionUnit" u ON u.id=r."unitId"
 WHERE r.id=s."runId" AND r.cycle=1 AND u."productSnapshot" @> '{"legacy":true}'::jsonb
 AND NOT EXISTS (SELECT 1 FROM "WorkflowRun" x WHERE x."unitId"=u.id AND x.cycle>1)
 ) THEN RETURN NEW; END IF;
 IF s.status<>'IN_PROGRESS' OR s.attempt<>NEW.attempt OR s."performedById" IS DISTINCT FROM NEW."createdById" THEN RAISE EXCEPTION 'Files must belong to the current performer and attempt'; END IF;
 RETURN NEW;
END; $function$
;
CREATE FUNCTION atlas_check_historical_step() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."completionMode"='HISTORICAL' AND NOT EXISTS (
   SELECT 1 FROM "WorkflowRun" r JOIN "ProductionUnit" u ON u.id=r."unitId"
   WHERE r.id=NEW."runId" AND r.cycle=1 AND u."productSnapshot" @> '{"legacy":true}'::jsonb
 ) THEN RAISE EXCEPTION 'Historical steps require an imported unit'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER historical_step_guard BEFORE INSERT ON "WorkflowStep" FOR EACH ROW EXECUTE FUNCTION atlas_check_historical_step();
COMMIT;
