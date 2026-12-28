ALTER TABLE "ProductModel" DROP CONSTRAINT "ProductModel_family_type_check",
 ADD CONSTRAINT "ProductModel_family_type_check" CHECK (
 family IN ('SAB-AF','SAB-DT','SAB-HB','SANGold','SAB-VR','Enclosure','WipeClone','TitanStor')
 AND ((family = 'Enclosure' AND "unitType" = 'DAE') OR (family <> 'Enclosure' AND "unitType" = 'DPE')));