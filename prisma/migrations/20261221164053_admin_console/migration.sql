-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "suspended_at" TIMESTAMPTZ(3),
ADD COLUMN     "suspended_reason" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "disabled_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "admin_notes" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "author_id" UUID,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_events" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "admin_id" UUID,
    "action" TEXT NOT NULL,
    "shop_id" UUID,
    "user_id" UUID,
    "details" JSONB,

    CONSTRAINT "admin_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_notes_shop_id_created_at_idx" ON "admin_notes"("shop_id", "created_at");

-- CreateIndex
CREATE INDEX "admin_events_at_idx" ON "admin_events"("at");

-- CreateIndex
CREATE INDEX "admin_events_shop_id_at_idx" ON "admin_events"("shop_id", "at");

-- CreateIndex
CREATE INDEX "admin_events_user_id_at_idx" ON "admin_events"("user_id", "at");

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_events" ADD CONSTRAINT "admin_events_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_events" ADD CONSTRAINT "admin_events_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_events" ADD CONSTRAINT "admin_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What the rules allow, kept by the database too.
ALTER TABLE "admin_notes" ADD CONSTRAINT "admin_notes_body_check" CHECK (length("body") BETWEEN 1 AND 2000);
ALTER TABLE "admin_events" ADD CONSTRAINT "admin_events_action_check" CHECK ("action" ~ '^[a-z]+\.[a-z_]+$');
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_suspended_reason_check" CHECK ("suspended_reason" IS NULL OR length("suspended_reason") <= 500);

-- The admin console's figures (decisions 279 and 290). The app role sees one shop at a time, so one
-- function gives, for every shop or one, its names, dates and counts, and nothing else: no customer,
-- no order's content, no money. It runs as the owner (like app_shop_ids(), migration "retention");
-- row-level security is forced on the owner too unless it is a superuser, so these policies let the
-- owner, and only the owner, read every shop's rows of the tables it counts, as shops_for_jobs and
-- staff_for_leads do for the shops and their staff.
CREATE POLICY branches_for_admin ON "branches" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY customers_for_admin ON "customers" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY designs_for_admin ON "designs" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY orders_for_admin ON "orders" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY invoices_for_admin ON "invoices" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY messages_for_admin ON "outbound_messages" FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY audit_logs_for_admin ON "audit_logs" FOR SELECT TO CURRENT_USER USING (true);

-- When a shop was last used (decision 280): its last action, leaving out Khayt's own (pausing and
-- resuming it), and the last day one of its people opened it.
CREATE FUNCTION app_admin_shops(only_shop uuid)
  RETURNS TABLE (
    shop_id uuid, name_ar text, name_en text, is_demo boolean, created_at timestamptz, suspended_at timestamptz,
    owner_id uuid, owner_name text,
    branches integer, team integer, joined integer,
    customers integer, designs integer, orders integer, orders_30 integer, invoices integer, messages_30 integer,
    last_action timestamptz, last_seen timestamptz
  )
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT t.id, t.name_ar, t.name_en, t.is_demo, t.created_at, t.suspended_at,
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
           (SELECT max(a.at) FROM public.audit_logs a WHERE a.tenant_id = t.id AND a.action NOT IN ('shop.paused', 'shop.resumed')),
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
