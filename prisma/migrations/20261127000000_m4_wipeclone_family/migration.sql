-- Enable the requested family without inventing product models, component lists or identifier codes.
ALTER TABLE "ProductModel" DROP CONSTRAINT "ProductModel_family_type_check";
ALTER TABLE "ProductModel" ADD CONSTRAINT "ProductModel_family_type_check"
CHECK ("family" IN ('SAB-AF','SAB-DT','SAB-HB','SANGold','SAB-VR','Enclosure','WipeClone')
  AND (("family"='Enclosure' AND "unitType"='DAE') OR ("family"<>'Enclosure' AND "unitType"='DPE')));
