BEGIN;
-- Retain immutable identities for audit while reserving them only for live records.
DROP INDEX "ProductionUnit_identifier_key", "ProductionUnit_identifierYear_identifierSequence_key",
  "ProductionUnit_customerSerial_key", "ProductionOrder_number_key";
CREATE UNIQUE INDEX "ProductionUnit_identifier_key" ON "ProductionUnit"(identifier) WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "ProductionUnit_active_sequence" ON "ProductionUnit"("identifierSequence") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "ProductionUnit_customerSerial_key" ON "ProductionUnit"("customerSerial") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "ProductionOrder_number_key" ON "ProductionOrder"(number) WHERE "deletedAt" IS NULL;
COMMIT;
