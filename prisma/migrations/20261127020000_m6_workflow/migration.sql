BEGIN;
-- CreateTable
CREATE TABLE "WorkflowTemplate" (
    "id" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "steps" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowRun" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "templateId" TEXT NOT NULL,
    "createdById" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowStep" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "definition" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "performedById" TEXT,
    "approvedById" TEXT,
    "startedAt" TIMESTAMPTZ(3),
    "submittedAt" TIMESTAMPTZ(3),
    "endedAt" TIMESTAMPTZ(3),
    "notes" TEXT NOT NULL DEFAULT '',
    "atpExecutor" TEXT NOT NULL DEFAULT '',
    "atpConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "evidence" TEXT,

    CONSTRAINT "WorkflowStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowEvent" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkflowFile" (
    "id" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkflowFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowTemplate_scopeKey_version_key" ON "WorkflowTemplate"("scopeKey", "version");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowRun_unitId_cycle_key" ON "WorkflowRun"("unitId", "cycle");

-- CreateIndex
CREATE INDEX "WorkflowStep_status_idx" ON "WorkflowStep"("status");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowStep_runId_key_key" ON "WorkflowStep"("runId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowStep_runId_position_key" ON "WorkflowStep"("runId", "position");

-- CreateIndex
CREATE INDEX "WorkflowEvent_stepId_createdAt_idx" ON "WorkflowEvent"("stepId", "createdAt");

-- CreateIndex
CREATE INDEX "WorkflowFile_stepId_attempt_idx" ON "WorkflowFile"("stepId", "attempt");

-- AddForeignKey
ALTER TABLE "WorkflowTemplate" ADD CONSTRAINT "WorkflowTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "WorkflowTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_runId_fkey" FOREIGN KEY ("runId") REFERENCES "WorkflowRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "WorkflowStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowEvent" ADD CONSTRAINT "WorkflowEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowFile" ADD CONSTRAINT "WorkflowFile_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "WorkflowStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkflowFile" ADD CONSTRAINT "WorkflowFile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "WorkflowTemplate" ADD CONSTRAINT "WorkflowTemplate_state" CHECK (version>0 AND jsonb_typeof(steps)='array' AND jsonb_array_length(steps)>=3 AND length(reason)>=3);
ALTER TABLE "WorkflowRun" ADD CONSTRAINT "WorkflowRun_cycle" CHECK (cycle>0 AND length(reason)>=3);
ALTER TABLE "WorkflowStep" ADD CONSTRAINT "WorkflowStep_state" CHECK (revision>=0 AND attempt>=0 AND position>=0 AND jsonb_typeof(definition)='object' AND definition->>'key'=key AND status IN ('NOT_STARTED','IN_PROGRESS','PENDING_APPROVAL','APPROVED','FAILED','SKIPPED') AND (status<>'NOT_STARTED' OR (attempt=0 AND "performedById" IS NULL AND "startedAt" IS NULL)) AND (status NOT IN ('IN_PROGRESS','PENDING_APPROVAL','APPROVED','FAILED') OR (attempt>0 AND "performedById" IS NOT NULL AND "startedAt" IS NOT NULL)) AND (status NOT IN ('PENDING_APPROVAL','APPROVED') OR "submittedAt" IS NOT NULL) AND (status<>'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedById"<>"performedById" AND "endedAt" IS NOT NULL AND evidence IS NOT NULL)) AND (status<>'SKIPPED' OR (key NOT IN ('ORDER','PARTS','FINAL') AND "endedAt" IS NOT NULL)));
ALTER TABLE "WorkflowFile" ADD CONSTRAINT "WorkflowFile_metadata" CHECK (attempt>0 AND size>0 AND length(title)>0 AND sha256 ~ '^[a-f0-9]{64}$');
CREATE FUNCTION atlas_guard_workflow_step() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Workflow history is immutable'; END IF;
 IF NEW.id<>OLD.id OR NEW."runId"<>OLD."runId" OR NEW.key<>OLD.key OR NEW.position<>OLD.position OR NEW.definition IS DISTINCT FROM OLD.definition THEN RAISE EXCEPTION 'Workflow definition is immutable'; END IF;
 IF OLD.status IN ('APPROVED','SKIPPED') OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Workflow revision or terminal state is immutable'; END IF;
 IF NEW.status='IN_PROGRESS' AND OLD.status IN ('NOT_STARTED','FAILED') THEN
  IF NEW.attempt<>OLD.attempt+1 THEN RAISE EXCEPTION 'Workflow retry must start a new attempt'; END IF;
 ELSIF NEW.attempt<>OLD.attempt OR NOT ((OLD.status='IN_PROGRESS' AND NEW.status IN ('IN_PROGRESS','PENDING_APPROVAL','FAILED','SKIPPED')) OR (OLD.status='PENDING_APPROVAL' AND NEW.status IN ('APPROVED','FAILED','SKIPPED')) OR (OLD.status IN ('NOT_STARTED','FAILED') AND NEW.status='SKIPPED')) THEN RAISE EXCEPTION 'Invalid workflow transition'; END IF;
 IF EXISTS (SELECT 1 FROM "WorkflowRun" r JOIN "WorkflowRun" newer ON newer."unitId"=r."unitId" AND newer.cycle>r.cycle WHERE r.id=NEW."runId") THEN RAISE EXCEPTION 'Archived workflow cannot change'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "WorkflowStep_guard" BEFORE UPDATE OR DELETE ON "WorkflowStep" FOR EACH ROW EXECUTE FUNCTION atlas_guard_workflow_step();
CREATE FUNCTION atlas_guard_workflow_upload() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE s "WorkflowStep"%ROWTYPE; BEGIN
 SELECT * INTO s FROM "WorkflowStep" WHERE id=NEW."stepId";
 IF s.status<>'IN_PROGRESS' OR s.attempt<>NEW.attempt OR s."performedById" IS DISTINCT FROM NEW."createdById" THEN RAISE EXCEPTION 'Files must belong to the current performer and attempt'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "WorkflowFile_attempt" BEFORE INSERT ON "WorkflowFile" FOR EACH ROW EXECUTE FUNCTION atlas_guard_workflow_upload();

CREATE TRIGGER "WorkflowTemplate_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "WorkflowTemplate" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "WorkflowTemplate_no_truncate" BEFORE TRUNCATE ON "WorkflowTemplate" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowTemplate_immutable" BEFORE UPDATE OR DELETE ON "WorkflowTemplate" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowRun_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "WorkflowRun" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "WorkflowRun_no_truncate" BEFORE TRUNCATE ON "WorkflowRun" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowRun_immutable" BEFORE UPDATE OR DELETE ON "WorkflowRun" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowStep_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "WorkflowStep" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "WorkflowStep_no_truncate" BEFORE TRUNCATE ON "WorkflowStep" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();

CREATE TRIGGER "WorkflowEvent_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "WorkflowEvent" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "WorkflowEvent_no_truncate" BEFORE TRUNCATE ON "WorkflowEvent" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowEvent_immutable" BEFORE UPDATE OR DELETE ON "WorkflowEvent" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowFile_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "WorkflowFile" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "WorkflowFile_no_truncate" BEFORE TRUNCATE ON "WorkflowFile" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "WorkflowFile_immutable" BEFORE UPDATE OR DELETE ON "WorkflowFile" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();

INSERT INTO "WorkflowTemplate" (id,"scopeKey",version,steps,reason) VALUES ('66000000-0000-4000-8000-000000000001','DEFAULT',1,'[{"key":"ORDER","title":"دریافت سفارش تولید","executorRoles":["ADMIN","MANAGER","PRODUCTION"],"approverRoles":["ADMIN","MANAGER"],"dependencies":[],"required":true,"fileRequired":true,"notesRequired":false},{"key":"PARTS","title":"دریافت قطعات از انبار","executorRoles":["ADMIN","MANAGER","PRODUCTION","HARDWARE"],"approverRoles":["ADMIN","MANAGER","HARDWARE"],"dependencies":["ORDER"],"required":true,"fileRequired":false,"notesRequired":false},{"key":"HW_INSTALL","title":"نصب سخت‌افزاری","executorRoles":["ADMIN","MANAGER","PRODUCTION","HARDWARE"],"approverRoles":["ADMIN","MANAGER","HARDWARE"],"dependencies":["PARTS"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"HW_CHECK","title":"بررسی صحت نصب سخت‌افزار","executorRoles":["ADMIN","MANAGER","HARDWARE"],"approverRoles":["ADMIN","MANAGER","HARDWARE"],"dependencies":["HW_INSTALL"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"SW_INSTALL","title":"نصب نرم‌افزار","executorRoles":["ADMIN","MANAGER","PRODUCTION","SOFTWARE"],"approverRoles":["ADMIN","MANAGER","SOFTWARE"],"dependencies":["HW_CHECK"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"SW_CHECK","title":"بررسی صحت نصب نرم‌افزار","executorRoles":["ADMIN","MANAGER","SOFTWARE"],"approverRoles":["ADMIN","MANAGER","SOFTWARE"],"dependencies":["SW_INSTALL"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"ATP","title":"اجرای ATP و تأیید فایل","executorRoles":["ADMIN","MANAGER","PRODUCTION","SUPPORT"],"approverRoles":["ADMIN","MANAGER","PRODUCTION"],"dependencies":["SW_CHECK"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"DOCUMENTS","title":"ثبت لاگ و اطلاعات تکمیلی","executorRoles":["ADMIN","MANAGER","PRODUCTION"],"approverRoles":["ADMIN","MANAGER"],"dependencies":["PARTS"],"required":true,"fileRequired":true,"notesRequired":false},{"key":"FINAL","title":"کنترل کیفی نهایی و بسته‌بندی","executorRoles":["ADMIN","MANAGER","PRODUCTION","HARDWARE"],"approverRoles":["ADMIN","MANAGER"],"dependencies":["ORDER","PARTS","HW_INSTALL","HW_CHECK","SW_INSTALL","SW_CHECK","ATP","DOCUMENTS"],"required":true,"fileRequired":true,"notesRequired":false}]'::jsonb,'قالب پیش‌فرض مراحل تولید M6');
-- Existing in-flight units receive pending steps, without fabricated past approvals.
INSERT INTO "WorkflowRun" (id,"unitId",cycle,"templateId",reason) SELECT gen_random_uuid()::text,id,1,'66000000-0000-4000-8000-000000000001','فعال‌سازی مراحل برای دستگاه موجود در M6' FROM "ProductionUnit" WHERE status IN ('WAITING','IN_PRODUCTION','PAUSED','RETURNED');
INSERT INTO "WorkflowStep" (id,"runId",key,position,definition) SELECT gen_random_uuid()::text,r.id,d.value->>'key',(d.ordinality-1)::int,d.value FROM "WorkflowRun" r JOIN "WorkflowTemplate" t ON t.id=r."templateId" CROSS JOIN LATERAL jsonb_array_elements(t.steps) WITH ORDINALITY d(value,ordinality);

UPDATE "Role" SET permissions=array_append(permissions,'workflow.execute'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','PRODUCTION','HARDWARE','SOFTWARE','SUPPORT') AND NOT ('workflow.execute'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'workflow.approve'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','HARDWARE','SOFTWARE','PRODUCTION') AND NOT ('workflow.approve'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'workflow.control'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER') AND NOT ('workflow.control'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'workflow.configure'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN') AND NOT ('workflow.configure'=ANY(permissions));
COMMIT;
