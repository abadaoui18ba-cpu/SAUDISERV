-- The foundation of the business modules (docs/modules-architecture.md, decisions 385 to 392): the
-- modules a plan gives and a shop paid for, when a shop had each one switched on, what happened in
-- the shop, and which module took it. Nothing of it shows until a module is built.

-- AlterTable
ALTER TABLE "packs" ADD COLUMN     "modules" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "pack_modules" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "tenant_modules" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "module" TEXT NOT NULL,
    "on_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "off_at" TIMESTAMPTZ(3),

    CONSTRAINT "tenant_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,

    CONSTRAINT "shop_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_takes" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "event_id" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_takes_pkey" PRIMARY KEY ("tenant_id","event_id","module")
);

-- CreateIndex
CREATE INDEX "tenant_modules_tenant_id_module_on_at_idx" ON "tenant_modules"("tenant_id", "module", "on_at");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_modules_tenant_id_id_key" ON "tenant_modules"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "shop_events_tenant_id_kind_at_idx" ON "shop_events"("tenant_id", "kind", "at");

-- CreateIndex
CREATE UNIQUE INDEX "shop_events_tenant_id_id_key" ON "shop_events"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "tenant_modules" ADD CONSTRAINT "tenant_modules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_events" ADD CONSTRAINT "shop_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_takes" ADD CONSTRAINT "event_takes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_takes" ADD CONSTRAINT "event_takes_tenant_id_event_id_fkey" FOREIGN KEY ("tenant_id", "event_id") REFERENCES "shop_events"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Shop tables like the others.
SELECT app_enable_tenant_rls('tenant_modules');
SELECT app_enable_tenant_rls('shop_events');
SELECT app_enable_tenant_rls('event_takes');

-- A module is switched on once at a time, and off after it was on.
CREATE UNIQUE INDEX "tenant_modules_open_key" ON "tenant_modules"("tenant_id", "module") WHERE "off_at" IS NULL;
ALTER TABLE "tenant_modules" ADD CONSTRAINT "tenant_modules_period_check" CHECK ("off_at" IS NULL OR "off_at" >= "on_at");
