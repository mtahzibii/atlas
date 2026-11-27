-- CreateTable
CREATE TABLE "TestBatch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "partModelId" TEXT NOT NULL,
    "testedAt" TIMESTAMPTZ(3) NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestedPart" (
    "id" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "partModelId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "testedAt" TIMESTAMPTZ(3) NOT NULL,
    "result" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "everInstalled" BOOLEAN NOT NULL DEFAULT false,
    "installedUnitId" TEXT,
    "installedUnitLabel" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TestedPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestedPartEvent" (
    "id" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestedPartEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestLogFile" (
    "id" TEXT NOT NULL,
    "batchId" TEXT,
    "partId" TEXT,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TestLogFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TestBatch_code_key" ON "TestBatch"("code");

-- CreateIndex
CREATE UNIQUE INDEX "TestedPart_serial_key" ON "TestedPart"("serial");

-- CreateIndex
CREATE INDEX "TestedPart_partModelId_status_testedAt_idx" ON "TestedPart"("partModelId", "status", "testedAt");

-- CreateIndex
CREATE INDEX "TestedPart_createdById_testedAt_idx" ON "TestedPart"("createdById", "testedAt");

-- CreateIndex
CREATE INDEX "TestedPartEvent_partId_createdAt_idx" ON "TestedPartEvent"("partId", "createdAt");

-- AddForeignKey
ALTER TABLE "TestBatch" ADD CONSTRAINT "TestBatch_partModelId_fkey" FOREIGN KEY ("partModelId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestBatch" ADD CONSTRAINT "TestBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_partModelId_fkey" FOREIGN KEY ("partModelId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "TestBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestedPartEvent" ADD CONSTRAINT "TestedPartEvent_partId_fkey" FOREIGN KEY ("partId") REFERENCES "TestedPart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestedPartEvent" ADD CONSTRAINT "TestedPartEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestLogFile" ADD CONSTRAINT "TestLogFile_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "TestBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestLogFile" ADD CONSTRAINT "TestLogFile_partId_fkey" FOREIGN KEY ("partId") REFERENCES "TestedPart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestLogFile" ADD CONSTRAINT "TestLogFile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "Role" SET permissions=array_append(permissions,'tested-parts.manage') WHERE code IN ('ADMIN','HARDWARE','WAREHOUSE') AND NOT ('tested-parts.manage'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'tested-parts.status') WHERE code IN ('ADMIN','HARDWARE','WAREHOUSE','MANAGER') AND NOT ('tested-parts.status'=ANY(permissions));
CREATE TRIGGER "TestBatch_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "TestBatch" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "TestedPart_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "TestedPart" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "TestedPartEvent_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "TestedPartEvent" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "TestLogFile_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "TestLogFile" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_serial_check" CHECK (length(serial) BETWEEN 1 AND 128 AND serial=upper(btrim(serial)) AND serial ~ '^[!-~]+$');
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_state_check" CHECK (result IN ('PASS','FAIL') AND status IN ('FREE','INSTALLED','REMOVED','DEFECTIVE','QUARANTINE') AND (status <> 'FREE' OR result='PASS') AND (status <> 'REMOVED' OR "everInstalled") AND ((status='INSTALLED' AND "installedUnitId" IS NOT NULL AND "installedUnitLabel" IS NOT NULL AND "everInstalled") OR (status<>'INSTALLED' AND "installedUnitId" IS NULL)));
ALTER TABLE "TestLogFile" ADD CONSTRAINT "TestLogFile_target_check" CHECK (("batchId" IS NULL) <> ("partId" IS NULL));
ALTER TABLE "TestLogFile" ADD CONSTRAINT "TestLogFile_size_check" CHECK (size > 0);
CREATE FUNCTION atlas_guard_tested_part() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."everInstalled" AND NOT NEW."everInstalled" THEN RAISE EXCEPTION 'Installation history cannot be cleared'; END IF;
 IF (OLD."everInstalled" OR OLD.status='INSTALLED') AND OLD.serial <> NEW.serial THEN RAISE EXCEPTION 'Installed serial cannot be changed'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "TestedPart_guard" BEFORE UPDATE ON "TestedPart" FOR EACH ROW EXECUTE FUNCTION atlas_guard_tested_part();
CREATE FUNCTION atlas_immutable_test_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Test history and log metadata are immutable'; END; $$;
CREATE TRIGGER "TestedPartEvent_immutable" BEFORE UPDATE OR DELETE ON "TestedPartEvent" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_test_history();
CREATE TRIGGER "TestedPartEvent_no_truncate" BEFORE TRUNCATE ON "TestedPartEvent" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_test_history();
CREATE TRIGGER "TestLogFile_immutable" BEFORE UPDATE OR DELETE ON "TestLogFile" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_test_history();
CREATE TRIGGER "TestLogFile_no_truncate" BEFORE TRUNCATE ON "TestLogFile" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_test_history();
