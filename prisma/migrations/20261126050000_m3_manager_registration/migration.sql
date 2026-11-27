-- The production manager owns operational tested-parts work, including registration.
-- Preserve customized grants and update existing installations without resetting users.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('atlas:admin-write'));
UPDATE "Role"
SET permissions = array_append(permissions, 'tested-parts.manage'),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE code = 'MANAGER'
  AND NOT ('tested-parts.manage' = ANY(permissions));
COMMIT;
