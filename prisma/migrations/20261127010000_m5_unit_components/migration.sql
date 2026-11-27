BEGIN;
-- AlterTable
ALTER TABLE "ProductionUnit" ADD COLUMN     "partsLockedAt" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "PartIdentity" (
    "id" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "partModelId" TEXT NOT NULL,
    "testedPartId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'FREE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitComponent" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "partModelId" TEXT NOT NULL,
    "physicalPartId" TEXT,
    "snapshot" JSONB NOT NULL,
    "testVerified" BOOLEAN NOT NULL DEFAULT false,
    "installedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "installedById" TEXT NOT NULL,
    "removedAt" TIMESTAMPTZ(3),
    "removedById" TEXT,
    "removalReason" TEXT,
    "removalDisposition" TEXT,
    "replacesId" TEXT,

    CONSTRAINT "UnitComponent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitPartsChange" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "baseVersion" INTEGER NOT NULL,
    "approvedVersion" INTEGER,
    "rows" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "UnitPartsChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartIdentityEvent" (
    "id" TEXT NOT NULL,
    "identityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartIdentityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartIdentity_serial_key" ON "PartIdentity"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "PartIdentity_testedPartId_key" ON "PartIdentity"("testedPartId");

-- CreateIndex
CREATE UNIQUE INDEX "UnitComponent_replacesId_key" ON "UnitComponent"("replacesId");

-- CreateIndex
CREATE INDEX "UnitComponent_unitId_removedAt_idx" ON "UnitComponent"("unitId", "removedAt");

-- CreateIndex
CREATE INDEX "UnitComponent_physicalPartId_installedAt_idx" ON "UnitComponent"("physicalPartId", "installedAt");

-- CreateIndex
CREATE INDEX "UnitPartsChange_unitId_status_idx" ON "UnitPartsChange"("unitId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "UnitPartsChange_unitId_approvedVersion_key" ON "UnitPartsChange"("unitId", "approvedVersion");

-- CreateIndex
CREATE INDEX "PartIdentityEvent_identityId_createdAt_idx" ON "PartIdentityEvent"("identityId", "createdAt");

-- AddForeignKey
ALTER TABLE "TestedPart" ADD CONSTRAINT "TestedPart_installedUnitId_fkey" FOREIGN KEY ("installedUnitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "PartIdentity" ADD CONSTRAINT "PartIdentity_partModelId_fkey" FOREIGN KEY ("partModelId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartIdentity" ADD CONSTRAINT "PartIdentity_testedPartId_fkey" FOREIGN KEY ("testedPartId") REFERENCES "TestedPart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_partModelId_fkey" FOREIGN KEY ("partModelId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_physicalPartId_fkey" FOREIGN KEY ("physicalPartId") REFERENCES "PartIdentity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_installedById_fkey" FOREIGN KEY ("installedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_replacesId_fkey" FOREIGN KEY ("replacesId") REFERENCES "UnitComponent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartIdentityEvent" ADD CONSTRAINT "PartIdentityEvent_identityId_fkey" FOREIGN KEY ("identityId") REFERENCES "PartIdentity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartIdentityEvent" ADD CONSTRAINT "PartIdentityEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The legacy M3 test fixture used synthetic installedUnitId markers. The NOT VALID FK above
-- preserves those old rows for explicit review, while enforcing every new installation/update.
CREATE UNIQUE INDEX "UnitComponent_active_slot" ON "UnitComponent"("unitId","rowKey",slot) WHERE "removedAt" IS NULL;
CREATE UNIQUE INDEX "UnitComponent_active_identity" ON "UnitComponent"("physicalPartId") WHERE "removedAt" IS NULL AND "physicalPartId" IS NOT NULL;
ALTER TABLE "PartIdentity" ADD CONSTRAINT "PartIdentity_serial_check" CHECK (length(serial) BETWEEN 1 AND 128 AND serial=upper(btrim(serial)) AND serial ~ '^[!-~]+$');
ALTER TABLE "PartIdentity" ADD CONSTRAINT "PartIdentity_status_check" CHECK (status IN ('FREE','INSTALLED','REMOVED','DEFECTIVE','QUARANTINE'));
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_identity_check" CHECK (jsonb_typeof(snapshot)='object' AND (("physicalPartId" IS NULL AND COALESCE(snapshot->>'serial','')='') OR ("physicalPartId" IS NOT NULL AND COALESCE(length(snapshot->>'serial'),0)>0)));
ALTER TABLE "UnitComponent" ADD CONSTRAINT "UnitComponent_state_check" CHECK (slot>=0 AND slot<10000 AND (("removedAt" IS NULL AND "removedById" IS NULL AND "removalReason" IS NULL AND "removalDisposition" IS NULL) OR ("removedAt" IS NOT NULL AND "removalReason" IS NOT NULL AND "removalDisposition" IS NOT NULL AND "removedAt">="installedAt" AND "removedById" IS NOT NULL AND length("removalReason")>=3 AND "removalDisposition" IN ('FREE','REMOVED','DEFECTIVE','QUARANTINE'))));
ALTER TABLE "UnitPartsChange" ADD CONSTRAINT "UnitPartsChange_state_check" CHECK ("baseVersion">=0 AND jsonb_typeof(rows)='array' AND jsonb_array_length(rows)>0 AND length(reason)>=3 AND ((status='PENDING' AND "approvedVersion" IS NULL AND "decidedById" IS NULL AND "decidedAt" IS NULL AND "decisionNote" IS NULL) OR (status IN ('APPROVED','REJECTED') AND "decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL AND "decisionNote" IS NOT NULL AND length("decisionNote")>=3 AND ((status='APPROVED' AND "approvedVersion" IS NOT NULL AND "approvedVersion"="baseVersion"+1) OR (status='REJECTED' AND "approvedVersion" IS NULL)))));

UPDATE "ProductionUnit" SET "partsLockedAt"=COALESCE("deliveredAt",CURRENT_TIMESTAMP) WHERE status IN ('WAREHOUSE','DELIVERED','RETURNED') OR "deliveredAt" IS NOT NULL;
CREATE FUNCTION atlas_guard_parts_lock() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."partsLockedAt" IS NOT NULL AND NEW."partsLockedAt" IS DISTINCT FROM OLD."partsLockedAt" THEN RAISE EXCEPTION 'Parts completion lock is immutable'; END IF;
 IF NEW."partsLockedAt" IS NULL AND (NEW.status IN ('WAREHOUSE','DELIVERED') OR NEW."deliveredAt" IS NOT NULL) THEN NEW."partsLockedAt"=CURRENT_TIMESTAMP; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "ProductionUnit_parts_lock" BEFORE UPDATE ON "ProductionUnit" FOR EACH ROW EXECUTE FUNCTION atlas_guard_parts_lock();

CREATE FUNCTION atlas_guard_part_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Part identity cannot be deleted'; END IF;
 IF NEW.serial IS DISTINCT FROM OLD.serial OR NEW."partModelId"<>OLD."partModelId" OR NEW."createdAt"<>OLD."createdAt" OR (OLD."testedPartId" IS NOT NULL AND NEW."testedPartId" IS DISTINCT FROM OLD."testedPartId") THEN RAISE EXCEPTION 'Part identity is immutable'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "PartIdentity_guard" BEFORE UPDATE OR DELETE ON "PartIdentity" FOR EACH ROW EXECUTE FUNCTION atlas_guard_part_identity();
CREATE FUNCTION atlas_guard_component_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Installation history is immutable'; END IF;
 IF OLD."removedAt" IS NOT NULL OR NEW."removedAt" IS NULL OR (to_jsonb(NEW)-ARRAY['removedAt','removedById','removalReason','removalDisposition']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['removedAt','removedById','removalReason','removalDisposition']) THEN RAISE EXCEPTION 'Installation history is immutable except for removal'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "UnitComponent_guard" BEFORE UPDATE OR DELETE ON "UnitComponent" FOR EACH ROW EXECUTE FUNCTION atlas_guard_component_history();
CREATE FUNCTION atlas_guard_parts_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'PENDING' THEN RAISE EXCEPTION 'Parts decision history is immutable'; END IF;
 IF NEW.status NOT IN ('APPROVED','REJECTED') OR (to_jsonb(NEW)-ARRAY['status','approvedVersion','decidedById','decidedAt','decisionNote']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','approvedVersion','decidedById','decidedAt','decisionNote']) THEN RAISE EXCEPTION 'Only a pending parts decision can be recorded'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "UnitPartsChange_guard" BEFORE UPDATE OR DELETE ON "UnitPartsChange" FOR EACH ROW EXECUTE FUNCTION atlas_guard_parts_change();
CREATE FUNCTION atlas_check_installation_identity() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE identity_id TEXT; physical "PartIdentity"%ROWTYPE; installed "UnitComponent"%ROWTYPE; tested "TestedPart"%ROWTYPE; BEGIN
 IF TG_TABLE_NAME='PartIdentity' THEN identity_id=NEW.id; ELSIF TG_TABLE_NAME='TestedPart' THEN SELECT id INTO identity_id FROM "PartIdentity" WHERE "testedPartId"=NEW.id; ELSE identity_id=NEW."physicalPartId"; END IF;
 IF identity_id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO physical FROM "PartIdentity" WHERE id=identity_id;
 SELECT * INTO installed FROM "UnitComponent" WHERE "physicalPartId"=identity_id AND "removedAt" IS NULL;
 IF (physical.status='INSTALLED') IS DISTINCT FROM (installed.id IS NOT NULL) THEN RAISE EXCEPTION 'Part status and active installation must match'; END IF;
 IF installed.id IS NOT NULL AND (installed."partModelId"<>physical."partModelId" OR installed.snapshot->>'serial' IS DISTINCT FROM physical.serial) THEN RAISE EXCEPTION 'Installed part identity mismatch'; END IF;
 IF physical."testedPartId" IS NOT NULL THEN
  SELECT * INTO tested FROM "TestedPart" WHERE id=physical."testedPartId";
  IF tested.serial<>physical.serial OR tested."partModelId"<>physical."partModelId" OR tested.status<>physical.status OR tested."installedUnitId" IS DISTINCT FROM installed."unitId" THEN RAISE EXCEPTION 'Tested part and physical identity must match'; END IF;
 END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER "PartIdentity_consistency" AFTER INSERT OR UPDATE ON "PartIdentity" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION atlas_check_installation_identity();
CREATE CONSTRAINT TRIGGER "UnitComponent_consistency" AFTER INSERT OR UPDATE ON "UnitComponent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION atlas_check_installation_identity();
CREATE CONSTRAINT TRIGGER "TestedPart_identity_consistency" AFTER INSERT OR UPDATE ON "TestedPart" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION atlas_check_installation_identity();

CREATE TRIGGER "PartIdentity_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "PartIdentity" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "UnitComponent_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "UnitComponent" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "UnitPartsChange_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "UnitPartsChange" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "PartIdentityEvent_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "PartIdentityEvent" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "PartIdentityEvent_immutable" BEFORE UPDATE OR DELETE ON "PartIdentityEvent" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "PartIdentityEvent_no_truncate" BEFORE TRUNCATE ON "PartIdentityEvent" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "UnitComponent_no_truncate" BEFORE TRUNCATE ON "UnitComponent" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "PartIdentity_no_truncate" BEFORE TRUNCATE ON "PartIdentity" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "UnitPartsChange_no_truncate" BEFORE TRUNCATE ON "UnitPartsChange" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();

UPDATE "Role" SET permissions=array_append(permissions,'parts.manage'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','PRODUCTION','HARDWARE') AND NOT ('parts.manage'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'parts.approve'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER') AND NOT ('parts.approve'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'parts.replace'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','PRODUCTION','HARDWARE','SUPPORT') AND NOT ('parts.replace'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'parts.disposition'),"updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','HARDWARE','WAREHOUSE') AND NOT ('parts.disposition'=ANY(permissions));
COMMIT;
