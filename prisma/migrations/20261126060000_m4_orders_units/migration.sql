-- CreateTable
CREATE TABLE "ProductionPurpose" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "requiresCustomer" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductionPurpose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "customerId" TEXT,
    "purposeId" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "dueAt" TIMESTAMPTZ(3),
    "notes" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductionOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionOrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "productModelId" TEXT NOT NULL,
    "bomVersionId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "ProductionOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionUnit" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "identifierYear" INTEGER NOT NULL,
    "identifierSequence" INTEGER NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "productModelId" TEXT NOT NULL,
    "bomVersionId" TEXT NOT NULL,
    "productSnapshot" JSONB NOT NULL,
    "unitType" TEXT NOT NULL,
    "purposeId" TEXT NOT NULL,
    "customerId" TEXT,
    "parentId" TEXT,
    "expansionNumber" INTEGER,
    "expansionCounter" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "pausedFromStatus" TEXT,
    "productionStartedAt" TIMESTAMPTZ(3),
    "customerAssignedAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "returnedAt" TIMESTAMPTZ(3),
    "ipmiIp" TEXT NOT NULL DEFAULT '',
    "internalIp" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductionUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnitIdentifierCounter" (
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "UnitIdentifierCounter_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "ProductionEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "unitId" TEXT,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionOrderFile" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionOrderFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductionPurpose_code_key" ON "ProductionPurpose"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionPurpose_name_key" ON "ProductionPurpose"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionOrder_number_key" ON "ProductionOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionOrderLine_orderId_position_key" ON "ProductionOrderLine"("orderId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionUnit_identifier_key" ON "ProductionUnit"("identifier");

-- CreateIndex
CREATE INDEX "ProductionUnit_customerId_status_idx" ON "ProductionUnit"("customerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionUnit_identifierYear_identifierSequence_key" ON "ProductionUnit"("identifierYear", "identifierSequence");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionUnit_parentId_expansionNumber_key" ON "ProductionUnit"("parentId", "expansionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionUnit_orderLineId_ordinal_key" ON "ProductionUnit"("orderLineId", "ordinal");

-- CreateIndex
CREATE INDEX "ProductionEvent_orderId_createdAt_idx" ON "ProductionEvent"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductionEvent_unitId_createdAt_idx" ON "ProductionEvent"("unitId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionOrderFile_orderId_version_key" ON "ProductionOrderFile"("orderId", "version");

-- AddForeignKey
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_purposeId_fkey" FOREIGN KEY ("purposeId") REFERENCES "ProductionPurpose"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrderLine" ADD CONSTRAINT "ProductionOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrderLine" ADD CONSTRAINT "ProductionOrderLine_productModelId_fkey" FOREIGN KEY ("productModelId") REFERENCES "ProductModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrderLine" ADD CONSTRAINT "ProductionOrderLine_bomVersionId_fkey" FOREIGN KEY ("bomVersionId") REFERENCES "BomVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_orderLineId_fkey" FOREIGN KEY ("orderLineId") REFERENCES "ProductionOrderLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_productModelId_fkey" FOREIGN KEY ("productModelId") REFERENCES "ProductModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_bomVersionId_fkey" FOREIGN KEY ("bomVersionId") REFERENCES "BomVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_purposeId_fkey" FOREIGN KEY ("purposeId") REFERENCES "ProductionPurpose"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionEvent" ADD CONSTRAINT "ProductionEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionEvent" ADD CONSTRAINT "ProductionEvent_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ProductionUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionEvent" ADD CONSTRAINT "ProductionEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrderFile" ADD CONSTRAINT "ProductionOrderFile_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ProductionOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionOrderFile" ADD CONSTRAINT "ProductionOrderFile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "Role" SET permissions=array_append(permissions,'production.manage'), "updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER','PRODUCTION') AND NOT ('production.manage'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'production.control'), "updatedAt"=CURRENT_TIMESTAMP WHERE code IN ('ADMIN','MANAGER') AND NOT ('production.control'=ANY(permissions));
CREATE TRIGGER "ProductionPurpose_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionPurpose" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductionOrder_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionOrder" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductionOrderLine_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionOrderLine" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductionUnit_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionUnit" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductionEvent_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionEvent" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductionOrderFile_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductionOrderFile" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE FUNCTION atlas_capture_unit_counter() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 INSERT INTO "AuditEvent" (id,"actorId",action,entity,"entityId","before","after")
 VALUES (gen_random_uuid()::text,NULLIF(current_setting('atlas.actor_id',true),''),'DATA_'||TG_OP,'UnitIdentifierCounter',NEW.year::text,CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END,to_jsonb(NEW));
 RETURN NEW;
END; $$;
CREATE TRIGGER "UnitIdentifierCounter_capture_change" AFTER INSERT OR UPDATE ON "UnitIdentifierCounter" FOR EACH ROW EXECUTE FUNCTION atlas_capture_unit_counter();
CREATE FUNCTION atlas_guard_unit_counter() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Unit counters cannot be deleted'; END IF;
 IF NEW.year<>OLD.year OR NEW."lastValue"<OLD."lastValue" THEN RAISE EXCEPTION 'Unit counters cannot decrease'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "UnitIdentifierCounter_guard" BEFORE UPDATE OR DELETE ON "UnitIdentifierCounter" FOR EACH ROW EXECUTE FUNCTION atlas_guard_unit_counter();
ALTER TABLE "UnitIdentifierCounter" ADD CONSTRAINT "UnitIdentifierCounter_positive" CHECK (year>0 AND "lastValue">=0);
ALTER TABLE "ProductionOrderLine" ADD CONSTRAINT "ProductionOrderLine_quantity" CHECK (quantity BETWEEN 1 AND 100 AND position>=0);
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_priority" CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT') AND revision>=0);
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_state" CHECK (status IN ('WAITING','IN_PRODUCTION','PAUSED','CANCELLED','WAREHOUSE','DELIVERED','RETURNED') AND "unitType" IN ('DPE','DAE') AND "identifierSequence">0 AND "identifierYear">0 AND ordinal>=0 AND revision>=0 AND "expansionCounter">=0 AND (("parentId" IS NULL AND "expansionNumber" IS NULL) OR ("parentId" IS NOT NULL AND "expansionNumber">0)) AND ("unitType"<>'DPE' OR "parentId" IS NULL) AND (status<>'DELIVERED' OR ("customerId" IS NOT NULL AND "deliveredAt" IS NOT NULL)) AND (status<>'RETURNED' OR "returnedAt" IS NOT NULL) AND (status<>'IN_PRODUCTION' OR "productionStartedAt" IS NOT NULL));
CREATE FUNCTION atlas_guard_unit_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Unit records cannot be deleted'; END IF;
 IF NEW.identifier IS DISTINCT FROM OLD.identifier OR NEW."identifierYear"<>OLD."identifierYear" OR NEW."identifierSequence"<>OLD."identifierSequence" OR NEW."orderId"<>OLD."orderId" OR NEW."orderLineId"<>OLD."orderLineId" OR NEW."productModelId"<>OLD."productModelId" OR NEW."bomVersionId"<>OLD."bomVersionId" OR NEW."unitType"<>OLD."unitType" OR NEW."productSnapshot" IS DISTINCT FROM OLD."productSnapshot" OR NEW.ordinal<>OLD.ordinal THEN RAISE EXCEPTION 'Unit identity and BOM reference are immutable'; END IF;
 IF OLD."productionStartedAt" IS NOT NULL AND NEW."productionStartedAt" IS DISTINCT FROM OLD."productionStartedAt" THEN RAISE EXCEPTION 'Assembly start timestamp is immutable'; END IF;
 IF NEW."expansionCounter"<OLD."expansionCounter" THEN RAISE EXCEPTION 'Expansion counters cannot decrease'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "ProductionUnit_identity_guard" BEFORE UPDATE OR DELETE ON "ProductionUnit" FOR EACH ROW EXECUTE FUNCTION atlas_guard_unit_identity();
CREATE FUNCTION atlas_check_unit_parent() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE current_unit "ProductionUnit"%ROWTYPE; parent_unit "ProductionUnit"%ROWTYPE; purpose_code TEXT; BEGIN
 SELECT * INTO current_unit FROM "ProductionUnit" WHERE id=NEW.id;
 IF current_unit."parentId" IS NOT NULL THEN
  SELECT * INTO parent_unit FROM "ProductionUnit" WHERE id=current_unit."parentId";
  IF parent_unit."unitType"<>'DPE' OR current_unit."unitType"<>'DAE' OR parent_unit."customerId" IS DISTINCT FROM current_unit."customerId" THEN RAISE EXCEPTION 'DAE parent must be a DPE for the same customer'; END IF;
 ELSIF current_unit."unitType"='DAE' THEN
  SELECT code INTO purpose_code FROM "ProductionPurpose" WHERE id=current_unit."purposeId";
  IF purpose_code<>'PREPRODUCTION' OR current_unit."customerId" IS NOT NULL OR current_unit.status IN ('WAREHOUSE','DELIVERED') THEN RAISE EXCEPTION 'Unparented DAE is restricted to preproduction'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM "ProductionUnit" child WHERE child."parentId"=current_unit.id AND child."customerId" IS DISTINCT FROM current_unit."customerId") THEN RAISE EXCEPTION 'DPE and DAE customers must match'; END IF;
 RETURN NULL;
END; $$;
CREATE CONSTRAINT TRIGGER "ProductionUnit_parent_guard" AFTER INSERT OR UPDATE ON "ProductionUnit" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION atlas_check_unit_parent();
CREATE FUNCTION atlas_immutable_production_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Production history and published order lines are immutable'; END; $$;
CREATE TRIGGER "ProductionEvent_immutable" BEFORE UPDATE OR DELETE ON "ProductionEvent" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionEvent_no_truncate" BEFORE TRUNCATE ON "ProductionEvent" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionOrderFile_immutable" BEFORE UPDATE OR DELETE ON "ProductionOrderFile" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionOrderFile_no_truncate" BEFORE TRUNCATE ON "ProductionOrderFile" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionOrderLine_immutable" BEFORE UPDATE OR DELETE ON "ProductionOrderLine" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionOrderLine_no_truncate" BEFORE TRUNCATE ON "ProductionOrderLine" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "ProductionUnit_no_truncate" BEFORE TRUNCATE ON "ProductionUnit" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
CREATE TRIGGER "UnitIdentifierCounter_no_truncate" BEFORE TRUNCATE ON "UnitIdentifierCounter" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_production_history();
