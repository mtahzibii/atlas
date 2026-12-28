ALTER TABLE "Role" ADD COLUMN "hiddenMenus" TEXT[] NOT NULL DEFAULT ARRAY['/checklists']::TEXT[];
