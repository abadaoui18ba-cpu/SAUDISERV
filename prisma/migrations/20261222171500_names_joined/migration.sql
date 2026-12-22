-- A customer is found however their name is spaced: عبد الله and عبدالله, Al-Harbi and Alharbi.
-- The key kept beside the name now also holds its words joined (nameKey in src/domain/search.ts).
ALTER TABLE "customers" NO FORCE ROW LEVEL SECURITY;
UPDATE "customers" SET "name_key" = btrim(regexp_replace("name_key", '[[:space:]‐-―-]+', ' ', 'g')) WHERE "name_key" ~ '[‐-―-]';
UPDATE "customers" SET "name_key" = "name_key" || ' ' || replace("name_key", ' ', '') WHERE position(' ' in "name_key") > 0;
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
