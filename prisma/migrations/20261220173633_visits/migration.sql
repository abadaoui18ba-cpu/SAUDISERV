-- Visits (src/domain/tracking.ts): the pages each browser opens and how long each stays in front of
-- the person, for Khayt's own team to see how shops find and use Khayt (the leads). Khayt's data, not
-- a shop's, so these tables have no tenant_id and no row-level security: only src/server/tracking.ts
-- and src/server/leads.ts use them. admins is read-only for the app role (scripts/db-setup.ts):
-- `pnpm admin` changes it as the owner, so the app can never make anyone an admin.

-- CreateTable
CREATE TABLE "admins" (
    "mobile" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("mobile")
);

-- CreateTable
CREATE TABLE "visitors" (
    "id" UUID NOT NULL,
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID,
    "linked_at" TIMESTAMPTZ(3),
    "referrer" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "utm_term" TEXT,
    "utm_content" TEXT,
    "landing_page" TEXT,
    "device" TEXT,

    CONSTRAINT "visitors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_views" (
    "id" UUID NOT NULL,
    "visitor_id" UUID NOT NULL,
    "user_id" UUID,
    "shop_id" UUID,
    "page" TEXT NOT NULL,
    "language" TEXT,
    "referrer" TEXT,
    "utm_source" TEXT,
    "utm_medium" TEXT,
    "utm_campaign" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "scrolled" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "page_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visitors_last_seen_at_idx" ON "visitors"("last_seen_at");

-- CreateIndex
CREATE INDEX "visitors_first_seen_at_idx" ON "visitors"("first_seen_at");

-- CreateIndex
CREATE INDEX "visitors_user_id_idx" ON "visitors"("user_id");

-- CreateIndex
CREATE INDEX "page_views_visitor_id_started_at_idx" ON "page_views"("visitor_id", "started_at");

-- CreateIndex
CREATE INDEX "page_views_started_at_idx" ON "page_views"("started_at");

-- CreateIndex
CREATE INDEX "page_views_user_id_started_at_idx" ON "page_views"("user_id", "started_at");

-- CreateIndex
CREATE INDEX "page_views_shop_id_started_at_idx" ON "page_views"("shop_id", "started_at");

-- AddForeignKey
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_visitor_id_fkey" FOREIGN KEY ("visitor_id") REFERENCES "visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- What the rules allow, kept by the database too.
ALTER TABLE "visitors" ADD CONSTRAINT "visitors_device_check" CHECK ("device" IN ('phone', 'tablet', 'computer'));
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_language_check" CHECK ("language" IN ('ar', 'en'));
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_seconds_check" CHECK ("seconds" BETWEEN 0 AND 86400);
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_scrolled_check" CHECK ("scrolled" BETWEEN 0 AND 100);
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_page_check" CHECK ("page" LIKE '/%' AND length("page") <= 400);

-- The leads screens name the shops a lead made or works in, and the shop a page was opened in. The
-- app role sees one shop at a time, so two functions give those names, and nothing else about a
-- shop. They run as the owner (like app_shop_ids(), migration "retention"); row-level security is
-- forced on the owner too unless it is a superuser, so staff_for_leads lets the owner, and only the
-- owner, read every shop's staff, as shops_for_jobs does for the shops themselves.
CREATE POLICY staff_for_leads ON "staff" FOR SELECT TO CURRENT_USER USING (true);

CREATE FUNCTION app_lead_shops(accounts uuid[])
  RETURNS TABLE (user_id uuid, shop_id uuid, role text, active boolean, name_ar text, name_en text, created_at timestamptz, is_demo boolean)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT s.user_id, t.id, s.role::text, s.active, t.name_ar, t.name_en, t.created_at, t.is_demo
      FROM public.staff s JOIN public.tenants t ON t.id = s.tenant_id
     WHERE s.user_id = ANY(accounts)
     ORDER BY t.created_at, t.id
  $$;

CREATE FUNCTION app_shop_names(shops uuid[])
  RETURNS TABLE (shop_id uuid, name_ar text, name_en text, is_demo boolean)
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$ SELECT t.id, t.name_ar, t.name_en, t.is_demo FROM public.tenants t WHERE t.id = ANY(shops) $$;

-- Only the app role may call them: scripts/db-setup.ts grants it.
REVOKE ALL ON FUNCTION app_lead_shops(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_shop_names(uuid[]) FROM PUBLIC;
