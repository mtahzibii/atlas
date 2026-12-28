BEGIN;
ALTER TABLE "PartModel" ADD COLUMN "companyCode" TEXT;
CREATE UNIQUE INDEX "PartModel_companyCode_key" ON "PartModel"("companyCode");
COMMIT;
