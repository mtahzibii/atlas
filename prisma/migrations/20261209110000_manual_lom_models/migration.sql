BEGIN;
ALTER TABLE "UnitPartsChange" ADD COLUMN "approvedRows" JSONB;
ALTER TABLE "UnitPartsChange" DROP CONSTRAINT "UnitPartsChange_state_check";
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_state_check" CHECK ("baseVersion">=0 AND jsonb_typeof(rows)='array' AND length(reason)>=3 AND ((status='PENDING' AND "approvedVersion" IS NULL AND "decidedById" IS NULL AND "decidedAt" IS NULL AND "decisionNote" IS NULL) OR (status IN ('APPROVED','REJECTED') AND "decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL AND length("decisionNote")>=3 AND ((status='APPROVED' AND "approvedVersion" IS NOT NULL AND "approvedVersion"="baseVersion"+1) OR (status='REJECTED' AND "approvedVersion" IS NULL)))));
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_approved_rows_check"
  CHECK ("approvedRows" IS NULL OR (status = 'APPROVED' AND jsonb_typeof("approvedRows") = 'array'));
CREATE OR REPLACE FUNCTION atlas_guard_parts_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'PENDING' THEN RAISE EXCEPTION 'Parts decision history is immutable'; END IF;
 IF NEW.status NOT IN ('APPROVED','REJECTED') OR (to_jsonb(NEW)-ARRAY['status','approvedVersion','decidedById','decidedAt','decisionNote','approvedRows']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','approvedVersion','decidedById','decidedAt','decisionNote','approvedRows']) THEN RAISE EXCEPTION 'Only a pending parts decision can be recorded'; END IF;
 RETURN NEW;
END; $$;
COMMIT;
