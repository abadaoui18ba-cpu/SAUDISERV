-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_event_kind" ADD VALUE 'stage_done';
ALTER TYPE "order_event_kind" ADD VALUE 'stage_redone';
ALTER TYPE "order_event_kind" ADD VALUE 'stage_back';
ALTER TYPE "order_event_kind" ADD VALUE 'rework';
ALTER TYPE "order_event_kind" ADD VALUE 'assigned';
ALTER TYPE "order_event_kind" ADD VALUE 'problem';

-- AlterTable
ALTER TABLE "order_events" ADD COLUMN     "stage" "order_stage",
ADD COLUMN     "worker_id" UUID;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "cutter_id" UUID,
ADD COLUMN     "embroiderer_id" UUID,
ADD COLUMN     "finisher_id" UUID,
ADD COLUMN     "inspector_id" UUID,
ADD COLUMN     "problem" TEXT,
ADD COLUMN     "tailor_id" UUID;

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "pin_failures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pin_locked_until" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "workshop_devices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "set_up_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "worker_id" UUID,
    "worker_until" TIMESTAMPTZ(3),

    CONSTRAINT "workshop_devices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workshop_devices_token_hash_key" ON "workshop_devices"("token_hash");

-- CreateIndex
CREATE INDEX "workshop_devices_tenant_id_created_at_idx" ON "workshop_devices"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "workshop_devices_tenant_id_id_key" ON "workshop_devices"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "order_events_tenant_id_item_id_kind_idx" ON "order_events"("tenant_id", "item_id", "kind");

-- CreateIndex
CREATE INDEX "order_events_tenant_id_worker_id_kind_at_idx" ON "order_events"("tenant_id", "worker_id", "kind", "at");

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_cutter_id_fkey" FOREIGN KEY ("tenant_id", "cutter_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_tailor_id_fkey" FOREIGN KEY ("tenant_id", "tailor_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_embroiderer_id_fkey" FOREIGN KEY ("tenant_id", "embroiderer_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_finisher_id_fkey" FOREIGN KEY ("tenant_id", "finisher_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_inspector_id_fkey" FOREIGN KEY ("tenant_id", "inspector_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_tenant_id_worker_id_fkey" FOREIGN KEY ("tenant_id", "worker_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop_devices" ADD CONSTRAINT "workshop_devices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop_devices" ADD CONSTRAINT "workshop_devices_tenant_id_set_up_by_id_fkey" FOREIGN KEY ("tenant_id", "set_up_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workshop_devices" ADD CONSTRAINT "workshop_devices_tenant_id_worker_id_fkey" FOREIGN KEY ("tenant_id", "worker_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Workshop tablets, a shop table like the others.
SELECT app_enable_tenant_rls('workshop_devices');

-- A tablet's requests know only the token in its cookie, not the shop: the workshop module sets
-- app.device_token_hash (the SHA-256 of that token) in its own transaction and may then read that
-- one row, to learn the shop. Everything after that runs in the shop's context (withTenant).
-- Read-only, like link_by_token.
CREATE FUNCTION app_current_device_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.device_token_hash', true), '') $$;

CREATE POLICY device_by_token ON "workshop_devices" FOR SELECT
  USING (token_hash = app_current_device_token_hash());

-- Limits from src/domain/production.ts.
ALTER TABLE "staff" ADD CONSTRAINT "staff_pin_failures_check" CHECK ("pin_failures" >= 0);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_problem_check" CHECK (char_length("problem") BETWEEN 1 AND 200);
ALTER TABLE "workshop_devices" ADD CONSTRAINT "workshop_devices_name_check" CHECK (char_length("name") BETWEEN 1 AND 40);
ALTER TABLE "workshop_devices" ADD CONSTRAINT "workshop_devices_expiry_check" CHECK ("expires_at" > "created_at");
