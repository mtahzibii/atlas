-- CreateTable
-- CAT-01..09: catalog records and immutable BOM snapshots.
CREATE TABLE "PartCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "serialPolicy" TEXT NOT NULL DEFAULT 'REQUIRED',
    "requiresTest" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PartCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartModel" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "partNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "manufacturer" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PartModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartAlternative" (
    "id" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartAlternative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductModel" (
    "id" TEXT NOT NULL,
    "partNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "unitType" TEXT NOT NULL DEFAULT 'DPE',
    "chassisBrand" TEXT NOT NULL DEFAULT '',
    "controllerModel" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BomVersion" (
    "id" TEXT NOT NULL,
    "productModelId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "derivedFromId" TEXT,
    "customerId" TEXT,
    "orderReference" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL,
    "rows" JSONB NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BomVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogImport" (
    "id" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "summary" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartCategory_name_key" ON "PartCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PartModel_partNumber_key" ON "PartModel"("partNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PartAlternative_fromId_toId_key" ON "PartAlternative"("fromId", "toId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_name_key" ON "Customer"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_code_key" ON "Customer"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ProductModel_partNumber_key" ON "ProductModel"("partNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BomVersion_productModelId_version_key" ON "BomVersion"("productModelId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogImport_contentHash_key" ON "CatalogImport"("contentHash");

-- AddForeignKey
ALTER TABLE "PartModel" ADD CONSTRAINT "PartModel_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "PartCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartAlternative" ADD CONSTRAINT "PartAlternative_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartAlternative" ADD CONSTRAINT "PartAlternative_toId_fkey" FOREIGN KEY ("toId") REFERENCES "PartModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomVersion" ADD CONSTRAINT "BomVersion_productModelId_fkey" FOREIGN KEY ("productModelId") REFERENCES "ProductModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomVersion" ADD CONSTRAINT "BomVersion_derivedFromId_fkey" FOREIGN KEY ("derivedFromId") REFERENCES "BomVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BomVersion" ADD CONSTRAINT "BomVersion_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve existing role grants and add the new operational permission.
UPDATE "Role" SET permissions = array_append(permissions, 'catalog.manage') WHERE code IN ('ADMIN','MANAGER') AND NOT ('catalog.manage' = ANY(permissions));
CREATE TRIGGER "PartCategory_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "PartCategory" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "PartModel_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "PartModel" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "PartAlternative_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "PartAlternative" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "Customer_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "Customer" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "ProductModel_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "ProductModel" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "BomVersion_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "BomVersion" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
CREATE TRIGGER "CatalogImport_capture_change" AFTER INSERT OR UPDATE OR DELETE ON "CatalogImport" FOR EACH ROW EXECUTE FUNCTION atlas_capture_change();
ALTER TABLE "PartCategory" ADD CONSTRAINT "PartCategory_serialPolicy_check" CHECK ("serialPolicy" IN ('REQUIRED','OPTIONAL','NONE'));
ALTER TABLE "ProductModel" ADD CONSTRAINT "ProductModel_family_type_check" CHECK ("family" IN ('SAB-AF','SAB-DT','SAB-HB','SANGold','SAB-VR','Enclosure') AND (("family" = 'Enclosure' AND "unitType" = 'DAE') OR ("family" <> 'Enclosure' AND "unitType" = 'DPE')));
ALTER TABLE "PartAlternative" ADD CONSTRAINT "PartAlternative_canonical_check" CHECK ("fromId" < "toId");
ALTER TABLE "BomVersion" ADD CONSTRAINT "BomVersion_version_check" CHECK ("version" > 0 AND jsonb_typeof("rows") = 'array' AND jsonb_array_length("rows") > 0);
CREATE FUNCTION atlas_immutable_bom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'BOM versions are immutable'; END; $$;
CREATE TRIGGER "BomVersion_immutable" BEFORE UPDATE OR DELETE ON "BomVersion" FOR EACH ROW EXECUTE FUNCTION atlas_immutable_bom();
CREATE TRIGGER "BomVersion_no_truncate" BEFORE TRUNCATE ON "BomVersion" FOR EACH STATEMENT EXECUTE FUNCTION atlas_immutable_bom();
