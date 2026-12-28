BEGIN;
ALTER TABLE "Customer" ADD COLUMN "deletedAt" timestamptz(3);
ALTER TABLE "ProductionOrder" ADD COLUMN "deletedAt" timestamptz(3);
ALTER TABLE "ProductionUnit" ADD COLUMN "deletedAt" timestamptz(3);
COMMIT;
