CREATE TABLE "ArchivedDevice" (
  "productionId" integer PRIMARY KEY,
  "customerId" text REFERENCES "Customer"(id) ON DELETE RESTRICT,
  "productModelId" text REFERENCES "ProductModel"(id) ON DELETE RESTRICT,
  "purposeId" text REFERENCES "ProductionPurpose"(id) ON DELETE RESTRICT,
  "family" text,
  "folders" text[] NOT NULL,
  "sheets" jsonb NOT NULL,
  "sourceHash" text NOT NULL
);
CREATE INDEX "ArchivedDevice_customerId_idx" ON "ArchivedDevice" ("customerId");
