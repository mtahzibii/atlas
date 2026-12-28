INSERT INTO "ProductionPurpose" (id, code, name, "requiresCustomer", active, "updatedAt")
VALUES ('0b453fe5-a2a9-4df3-93ca-3f53ff924d41', 'INTERNAL_TEST', 'تست داخلی', false, true, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
