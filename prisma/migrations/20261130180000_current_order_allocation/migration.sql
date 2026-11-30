ALTER TABLE "ProductionUnit" ADD COLUMN "currentOrderId" TEXT;
ALTER TABLE "ProductionUnit" ADD CONSTRAINT "ProductionUnit_currentOrderId_fkey" FOREIGN KEY ("currentOrderId") REFERENCES "ProductionOrder"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ProductionUnit_currentOrderId_idx" ON "ProductionUnit"("currentOrderId");
UPDATE "ProductionUnit" SET "currentOrderId" = "orderId";
