-- CreateEnum
CREATE TYPE "design_status" AS ENUM ('draft', 'sent', 'changes', 'approved');

-- CreateEnum
CREATE TYPE "design_event_kind" AS ENUM ('created', 'copied', 'new_version', 'sent', 'approved_counter', 'approved_link', 'change_requested', 'link_stopped');

-- CreateEnum
CREATE TYPE "approval_channel" AS ENUM ('counter', 'link');

-- CreateTable
CREATE TABLE "catalog_choices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "key" TEXT NOT NULL,
    "price" INTEGER NOT NULL DEFAULT 0,
    "offered" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "catalog_choices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "designs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "number" INTEGER NOT NULL,
    "customer_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "status" "design_status" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "spec" JSONB NOT NULL,
    "change_note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "designs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "design_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL,
    "kind" "design_event_kind" NOT NULL,
    "staff_id" UUID,
    "link_id" UUID,
    "note" TEXT,
    "channel" "customer_channel",

    CONSTRAINT "design_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_approvals" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "design_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "approved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channel" "approval_channel" NOT NULL,
    "staff_id" UUID,
    "link_id" UUID,
    "snapshot" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "signature_key" TEXT,
    "image_key" TEXT,

    CONSTRAINT "design_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "design_links" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "token_hash" TEXT NOT NULL,
    "design_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "opened_at" TIMESTAMPTZ(3),

    CONSTRAINT "design_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "catalog_choices_tenant_id_id_key" ON "catalog_choices"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "catalog_choices_tenant_id_key_key" ON "catalog_choices"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "designs_tenant_id_customer_id_idx" ON "designs"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "designs_tenant_id_status_updated_at_idx" ON "designs"("tenant_id", "status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "designs_tenant_id_id_key" ON "designs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "designs_tenant_id_number_key" ON "designs"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "design_events_tenant_id_design_id_at_idx" ON "design_events"("tenant_id", "design_id", "at");

-- CreateIndex
CREATE INDEX "design_events_tenant_id_link_id_idx" ON "design_events"("tenant_id", "link_id");

-- CreateIndex
CREATE UNIQUE INDEX "design_events_tenant_id_id_key" ON "design_events"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "design_approvals_tenant_id_id_key" ON "design_approvals"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "design_approvals_tenant_id_design_id_version_key" ON "design_approvals"("tenant_id", "design_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "design_links_token_hash_key" ON "design_links"("token_hash");

-- CreateIndex
CREATE INDEX "design_links_tenant_id_design_id_idx" ON "design_links"("tenant_id", "design_id");

-- CreateIndex
CREATE UNIQUE INDEX "design_links_tenant_id_id_key" ON "design_links"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "catalog_choices" ADD CONSTRAINT "catalog_choices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designs" ADD CONSTRAINT "designs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designs" ADD CONSTRAINT "designs_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designs" ADD CONSTRAINT "designs_tenant_id_profile_id_fkey" FOREIGN KEY ("tenant_id", "profile_id") REFERENCES "customer_profiles"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "designs" ADD CONSTRAINT "designs_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_events" ADD CONSTRAINT "design_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_events" ADD CONSTRAINT "design_events_tenant_id_design_id_fkey" FOREIGN KEY ("tenant_id", "design_id") REFERENCES "designs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_approvals" ADD CONSTRAINT "design_approvals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_approvals" ADD CONSTRAINT "design_approvals_tenant_id_design_id_fkey" FOREIGN KEY ("tenant_id", "design_id") REFERENCES "designs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_links" ADD CONSTRAINT "design_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_links" ADD CONSTRAINT "design_links_tenant_id_design_id_fkey" FOREIGN KEY ("tenant_id", "design_id") REFERENCES "designs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "design_links" ADD CONSTRAINT "design_links_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Row-level security: each table is visible only in its shop's context.
SELECT app_enable_tenant_rls('catalog_choices');
SELECT app_enable_tenant_rls('designs');
SELECT app_enable_tenant_rls('design_events');
SELECT app_enable_tenant_rls('design_approvals');
SELECT app_enable_tenant_rls('design_links');

-- ---------------------------------------------------------------------------
-- The customer's approval link. Its page knows only the token, not the shop: the link module
-- sets app.link_token_hash (the SHA-256 of the token from the address) in its own
-- transaction and may then read that one row, to learn the shop. Everything after that runs
-- in the shop's context (withTenant). Read-only.
CREATE FUNCTION app_current_link_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.link_token_hash', true), '') $$;

CREATE POLICY link_by_token ON "design_links" FOR SELECT
  USING (token_hash = app_current_link_token_hash());

-- Prices are halalas, from nothing extra to 100,000 SAR (src/domain/catalog.ts PRICE_MAX).
ALTER TABLE "catalog_choices" ADD CONSTRAINT "catalog_choices_price_check" CHECK ("price" BETWEEN 0 AND 10000000);
ALTER TABLE "designs" ADD CONSTRAINT "designs_version_check" CHECK ("version" >= 1 AND "revision" >= 1 AND "number" >= 1);
ALTER TABLE "design_approvals" ADD CONSTRAINT "design_approvals_total_check" CHECK ("total" BETWEEN 0 AND 100000000);
ALTER TABLE "design_links" ADD CONSTRAINT "design_links_expiry_check" CHECK ("expires_at" > "created_at");
