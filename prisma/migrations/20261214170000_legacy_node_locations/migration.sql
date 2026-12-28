ALTER TABLE "ProductionUnit" ADD COLUMN "legacyLocations" JSONB;

-- Only clean untouched imported descriptions. Keep the original header in productSnapshot.
UPDATE "ProductionUnit" u SET notes=split_part(notes,' · ردیف · نام کالا',1),
  revision=revision+1, "updatedAt"=now()
WHERE "deletedAt" IS NULL AND "productSnapshot" @> '{"legacy":true}'
  AND notes LIKE '% · ردیف · نام کالا · %'
  AND notes=array_to_string(ARRAY(SELECT jsonb_array_elements_text(u."productSnapshot"->'header')),' · ');
