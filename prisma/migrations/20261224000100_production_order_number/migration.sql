ALTER TABLE "ProductionOrder" ADD COLUMN "productionNumber" TEXT;
CREATE UNIQUE INDEX "ProductionOrder_productionNumber_key" ON "ProductionOrder" ("productionNumber") WHERE "deletedAt" IS NULL;
