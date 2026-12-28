UPDATE "Role" SET permissions=array_append(permissions,'production.delivery') WHERE code='WAREHOUSE' AND NOT ('production.delivery'=ANY(permissions));
UPDATE "Role" SET permissions=array_append(permissions,'checklists.reorder') WHERE code='MANAGER' AND NOT ('checklists.reorder'=ANY(permissions));
