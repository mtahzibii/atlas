BEGIN;
ALTER TABLE "BomVersion" ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0);
CREATE UNIQUE INDEX "BomVersion_productModelId_version_revision_key" ON "BomVersion" ("productModelId","version",revision);
DROP INDEX "BomVersion_productModelId_version_key";
COMMIT;
