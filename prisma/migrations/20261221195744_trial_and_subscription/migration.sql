-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "paid_until" TIMESTAMPTZ(3),
ADD COLUMN     "trial_ends_at" TIMESTAMPTZ(3) NOT NULL DEFAULT (now() + '3 days'::interval),
ADD COLUMN     "trial_starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "subscription_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "month_price" INTEGER,
    "year_price" INTEGER,
    "bank_name" TEXT,
    "account_name" TEXT,
    "iban" TEXT,
    "contact_email" TEXT,
    "whatsapp" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_settings_pkey" PRIMARY KEY ("id")
);

-- Shops made before the trial (decision 293) got, from the columns' defaults above, 3 free days from
-- the moment this migration ran. What the rules allow, kept by the database too.
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_trial_check" CHECK ("trial_ends_at" > "trial_starts_at");
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_one_row" CHECK ("id" = 1);
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_prices_check"
  CHECK (("month_price" IS NULL OR "month_price" BETWEEN 1 AND 10000000) AND ("year_price" IS NULL OR "year_price" BETWEEN 1 AND 10000000));
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_iban_check" CHECK ("iban" IS NULL OR "iban" ~ '^SA[0-9]{22}$');
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_whatsapp_check" CHECK ("whatsapp" IS NULL OR "whatsapp" ~ '^\+9665[0-9]{8}$');
ALTER TABLE "subscription_settings" ADD CONSTRAINT "subscription_settings_text_check"
  CHECK (coalesce(length("bank_name"), 0) <= 120 AND coalesce(length("account_name"), 0) <= 120 AND coalesce(length("contact_email"), 0) <= 254);

-- The console's figures (decision 290) now say each shop's free days and paid time (decision 303),
-- and a shop's last action still leaves out Khayt's own: pausing, resuming, confirming a payment and
-- adding free days. Its columns change, so it is made again; scripts/db-setup.ts grants it again.
DROP FUNCTION app_admin_shops(uuid);
CREATE FUNCTION app_admin_shops(only_shop uuid)
  RETURNS TABLE (
    shop_id uuid, name_ar text, name_en text, is_demo boolean, created_at timestamptz, suspended_at timestamptz,
    trial_starts_at timestamptz, trial_ends_at timestamptz, paid_until timestamptz,
    owner_id uuid, owner_name text,
    branches integer, team integer, joined integer,
    customers integer, designs integer, orders integer, orders_30 integer, invoices integer, messages_30 integer,
    last_action timestamptz, last_seen timestamptz
  )
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT t.id, t.name_ar, t.name_en, t.is_demo, t.created_at, t.suspended_at,
           t.trial_starts_at, t.trial_ends_at, t.paid_until,
           o.user_id, o.name_ar,
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active AND s.user_id IS NOT NULL),
           (SELECT count(*)::int FROM public.customers c WHERE c.tenant_id = t.id AND c.deleted_at IS NULL),
           (SELECT count(*)::int FROM public.designs d WHERE d.tenant_id = t.id),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id AND r.created_at > now() - interval '30 days'),
           (SELECT count(*)::int FROM public.invoices i WHERE i.tenant_id = t.id AND i.type = 'invoice'),
           (SELECT count(*)::int FROM public.outbound_messages m WHERE m.tenant_id = t.id AND m.sent_at > now() - interval '30 days'),
           (SELECT max(a.at) FROM public.audit_logs a WHERE a.tenant_id = t.id AND a.action NOT IN ('shop.paused', 'shop.resumed', 'shop.subscribed', 'shop.trial_extended')),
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
