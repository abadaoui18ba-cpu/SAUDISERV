-- 7 free days instead of 3 (decision 380), for a new shop...
ALTER TABLE "tenants" ALTER COLUMN "trial_ends_at" SET DEFAULT (now() + '7 days'::interval);

-- ...and for the shops that haven't paid: 7 days from when theirs started, which opens again one that
-- locked before its seventh day. Days Khayt's team added stay when they run longer; a shop that has
-- paid keeps its dates.
ALTER TABLE "tenants" NO FORCE ROW LEVEL SECURITY;
UPDATE "tenants" SET "trial_ends_at" = "trial_starts_at" + '7 days'::interval
 WHERE "paid_until" IS NULL AND NOT "is_demo" AND "trial_ends_at" < "trial_starts_at" + '7 days'::interval;
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;
