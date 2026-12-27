-- Plans (decisions 312 to 324): Khayt's plans, a shop's plan and what it paid for, and the console's figures.

-- CreateTable
CREATE TABLE "packs" (
    "id" UUID NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "line_ar" TEXT,
    "line_en" TEXT,
    "month_price" INTEGER,
    "year_price" INTEGER,
    "points_of_sale" INTEGER,
    "workshops" INTEGER,
    "team" INTEGER,
    "tablets" INTEGER,
    "extra_point_of_sale_month" INTEGER,
    "extra_point_of_sale_year" INTEGER,
    "extra_workshop_month" INTEGER,
    "extra_workshop_year" INTEGER,
    "shown" BOOLEAN NOT NULL DEFAULT true,
    "retired_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "packs_pkey" PRIMARY KEY ("id")
);

-- The console's rules, held by the database too (src/domain/packs.ts): names and lines, prices from 1 halala to
-- SAR 100,000, numbers up to 1,000 (at least a point of sale and a person), and an extra only for an item with a number.
ALTER TABLE "packs" ADD CONSTRAINT "packs_names_check" CHECK (
  length(btrim("name_ar")) BETWEEN 1 AND 40 AND coalesce(length("name_en"), 1) BETWEEN 1 AND 40
  AND coalesce(length("line_ar"), 1) BETWEEN 1 AND 120 AND coalesce(length("line_en"), 1) BETWEEN 1 AND 120
);
ALTER TABLE "packs" ADD CONSTRAINT "packs_prices_check" CHECK (
  coalesce("month_price", 1) BETWEEN 1 AND 10000000 AND coalesce("year_price", 1) BETWEEN 1 AND 10000000
  AND coalesce("extra_point_of_sale_month", 1) BETWEEN 1 AND 10000000 AND coalesce("extra_point_of_sale_year", 1) BETWEEN 1 AND 10000000
  AND coalesce("extra_workshop_month", 1) BETWEEN 1 AND 10000000 AND coalesce("extra_workshop_year", 1) BETWEEN 1 AND 10000000
);
ALTER TABLE "packs" ADD CONSTRAINT "packs_numbers_check" CHECK (
  coalesce("points_of_sale", 1) BETWEEN 1 AND 1000 AND coalesce("workshops", 0) BETWEEN 0 AND 1000
  AND coalesce("team", 1) BETWEEN 1 AND 1000 AND coalesce("tablets", 0) BETWEEN 0 AND 1000
);
ALTER TABLE "packs" ADD CONSTRAINT "packs_extras_check" CHECK (
  ("points_of_sale" IS NOT NULL OR ("extra_point_of_sale_month" IS NULL AND "extra_point_of_sale_year" IS NULL))
  AND ("workshops" IS NOT NULL OR ("extra_workshop_month" IS NULL AND "extra_workshop_year" IS NULL))
);

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "pack_id" UUID,
ADD COLUMN     "pack_points_of_sale" INTEGER,
ADD COLUMN     "pack_tablets" INTEGER,
ADD COLUMN     "pack_team" INTEGER,
ADD COLUMN     "pack_workshops" INTEGER;

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_pack_numbers_check" CHECK (
  coalesce("pack_points_of_sale", 1) BETWEEN 1 AND 1000 AND coalesce("pack_workshops", 0) BETWEEN 0 AND 1000
  AND coalesce("pack_team", 1) BETWEEN 1 AND 1000 AND coalesce("pack_tablets", 0) BETWEEN 0 AND 1000
);

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "packs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The single price typed before becomes a first plan, without limits, and the shops that had paid are on it
-- (decision 320): nothing they have changes. Made only when there was a price or a payment.
INSERT INTO "packs" ("id", "name_ar", "name_en", "month_price", "year_price")
SELECT gen_random_uuid(), 'الأساسية', 'Basic', s."month_price", s."year_price"
  FROM (SELECT 1) AS one
  LEFT JOIN "subscription_settings" s ON s."id" = 1
 WHERE s."month_price" IS NOT NULL OR s."year_price" IS NOT NULL
    OR EXISTS (SELECT 1 FROM "tenants" t WHERE t."paid_until" IS NOT NULL AND NOT t."is_demo");

-- The shops table's row-level security is forced, for its owner too: lifted for this one statement, in this transaction.
ALTER TABLE "tenants" NO FORCE ROW LEVEL SECURITY;
UPDATE "tenants" SET "pack_id" = (SELECT "id" FROM "packs" LIMIT 1) WHERE "paid_until" IS NOT NULL AND NOT "is_demo";
ALTER TABLE "tenants" FORCE ROW LEVEL SECURITY;

-- AlterTable: the prices are the plans' now; the bank account and the contact stay.
ALTER TABLE "subscription_settings" DROP COLUMN "month_price",
DROP COLUMN "year_price";

-- The console's figures (decision 288), with each shop's plan and what it has open of what a plan covers.
DROP FUNCTION app_admin_shops(uuid);
CREATE FUNCTION app_admin_shops(only_shop uuid)
  RETURNS TABLE (
    shop_id uuid, name_ar text, name_en text, is_demo boolean, created_at timestamptz, suspended_at timestamptz,
    trial_starts_at timestamptz, trial_ends_at timestamptz, paid_until timestamptz,
    pack_id uuid, pack_points_of_sale integer, pack_workshops integer, pack_team integer, pack_tablets integer,
    owner_id uuid, owner_name text,
    branches integer, points_of_sale integer, workshops integer, team integer, joined integer, tablets integer,
    customers integer, designs integer, orders integer, orders_30 integer, invoices integer, messages_30 integer,
    last_action timestamptz, last_seen timestamptz
  )
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT t.id, t.name_ar, t.name_en, t.is_demo, t.created_at, t.suspended_at,
           t.trial_starts_at, t.trial_ends_at, t.paid_until,
           t.pack_id, t.pack_points_of_sale, t.pack_workshops, t.pack_team, t.pack_tablets,
           o.user_id, o.name_ar,
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active),
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active AND b.kind = 'showroom'),
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active AND b.kind = 'workshop'),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active AND s.user_id IS NOT NULL),
           (SELECT count(*)::int FROM public.workshop_devices w WHERE w.tenant_id = t.id AND w.expires_at > now()),
           (SELECT count(*)::int FROM public.customers c WHERE c.tenant_id = t.id AND c.deleted_at IS NULL),
           (SELECT count(*)::int FROM public.designs d WHERE d.tenant_id = t.id),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id AND r.created_at > now() - interval '30 days'),
           (SELECT count(*)::int FROM public.invoices i WHERE i.tenant_id = t.id AND i.type = 'invoice'),
           (SELECT count(*)::int FROM public.outbound_messages m WHERE m.tenant_id = t.id AND m.sent_at > now() - interval '30 days'),
           (SELECT max(a.at) FROM public.audit_logs a WHERE a.tenant_id = t.id
               AND a.action NOT IN ('shop.paused', 'shop.resumed', 'shop.subscribed', 'shop.trial_extended', 'shop.plan_changed')),
           (SELECT max(x.last_seen_at) FROM public.sessions x WHERE x.active_tenant_id = t.id)
      FROM public.tenants t
      LEFT JOIN LATERAL (
        SELECT s.user_id, s.name_ar FROM public.staff s
         WHERE s.tenant_id = t.id AND s.role = 'owner'
         ORDER BY s.active DESC, s.created_at, s.id
         LIMIT 1
      ) o ON true
     WHERE only_shop IS NULL OR t.id = only_shop
     ORDER BY t.created_at DESC, t.id
  $$;

-- Only the app role may call it: scripts/db-setup.ts grants it.
REVOKE ALL ON FUNCTION app_admin_shops(uuid) FROM PUBLIC;
