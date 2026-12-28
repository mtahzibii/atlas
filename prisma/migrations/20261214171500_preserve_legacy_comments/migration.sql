-- Reconstruct from the immutable header to keep operator comments following the column names.
WITH source AS (
  SELECT id, array_to_string(ARRAY(SELECT jsonb_array_elements_text(u."productSnapshot"->'header')),' · ') AS original
  FROM "ProductionUnit" u WHERE "deletedAt" IS NULL AND "productSnapshot" @> '{"legacy":true}'
), cleaned AS (
  SELECT id, original, regexp_replace(original,' · ردیف · (کد کالا · )?نام کالا · (شرکت سازنده · )?(پارت [^·]+ · )*تعداد · شماره سریال( · محل استفاده)?( · (تو ?ضیحات|ملاحظات))?( · نسخه [^·]+)?','') AS body FROM source
)
UPDATE "ProductionUnit" u SET notes=c.body,revision=revision+1,"updatedAt"=now()
FROM cleaned c WHERE c.id=u.id AND c.body<>c.original AND u.notes<>c.body
  AND u.notes IN (c.original,split_part(c.original,' · ردیف · نام کالا',1));
