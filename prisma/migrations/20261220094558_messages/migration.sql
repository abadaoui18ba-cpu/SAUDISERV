-- CreateEnum
CREATE TYPE "language" AS ENUM ('ar', 'en');

-- CreateEnum
CREATE TYPE "message_kind" AS ENUM ('confirmed', 'fitting_reminder', 'delayed', 'ready', 'delivered', 'approval', 'marketing');

-- CreateEnum
CREATE TYPE "message_channel" AS ENUM ('whatsapp', 'sms');

-- CreateEnum
CREATE TYPE "message_status" AS ENUM ('queued', 'sending', 'sent', 'delivered', 'failed', 'cancelled');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "language" "language" NOT NULL DEFAULT 'ar';

-- AlterTable
ALTER TABLE "dev_outbox" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'sms';

-- CreateTable
CREATE TABLE "outbound_messages" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "kind" "message_kind" NOT NULL,
    "customer_id" UUID NOT NULL,
    "order_id" UUID,
    "fitting_id" UUID,
    "design_id" UUID,
    "order_link_id" UUID,
    "design_link_id" UUID,
    "template_id" UUID,
    "batch_id" UUID,
    "opt_out_hash" TEXT,
    "channel" "message_channel" NOT NULL,
    "to_number" TEXT NOT NULL,
    "language" "language" NOT NULL,
    "body" TEXT NOT NULL,
    "status" "message_status" NOT NULL DEFAULT 'queued',
    "send_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "provider" TEXT,
    "provider_ref" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "outbound_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "outbound_messages_opt_out_hash_key" ON "outbound_messages"("opt_out_hash");

-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_created_at_idx" ON "outbound_messages"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_status_send_at_idx" ON "outbound_messages"("tenant_id", "status", "send_at");

-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_order_id_idx" ON "outbound_messages"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_customer_id_idx" ON "outbound_messages"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_batch_id_idx" ON "outbound_messages"("tenant_id", "batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "outbound_messages_tenant_id_id_key" ON "outbound_messages"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "outbound_messages_provider_provider_ref_key" ON "outbound_messages"("provider", "provider_ref");

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_fitting_id_fkey" FOREIGN KEY ("tenant_id", "fitting_id") REFERENCES "fittings"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_design_id_fkey" FOREIGN KEY ("tenant_id", "design_id") REFERENCES "designs"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_order_link_id_fkey" FOREIGN KEY ("tenant_id", "order_link_id") REFERENCES "order_links"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_design_link_id_fkey" FOREIGN KEY ("tenant_id", "design_link_id") REFERENCES "design_links"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Customer messages: a shop table like the others.
SELECT app_enable_tenant_rls('outbound_messages');

-- The link in a marketing message that stops offers. Like the approval and receipt links, its page
-- knows only the token: it sets app.link_token_hash (the SHA-256 of the token from the address) in
-- its own transaction and may then read that one message, to learn the shop and the customer.
-- Read-only.
CREATE POLICY message_by_opt_out_token ON "outbound_messages" FOR SELECT
  USING (opt_out_hash = app_current_link_token_hash());

-- A provider's delivery report names its own id for a message, not the shop: the messages module
-- sets app.provider_ref ("provider:id") in its own transaction and may then read that one message,
-- to learn the shop. Read-only.
CREATE FUNCTION app_current_provider_ref() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.provider_ref', true), '') $$;

CREATE POLICY message_by_provider_ref ON "outbound_messages" FOR SELECT
  USING (provider_ref IS NOT NULL AND provider || ':' || provider_ref = app_current_provider_ref());

-- What each kind of message is about: an order, a design, or neither (marketing). A message
-- carries at most one link of the customer's, and a marketing message the one that stops offers.
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_subject_check"
  CHECK (CASE "kind"
           WHEN 'approval' THEN "design_id" IS NOT NULL AND "order_id" IS NULL
           WHEN 'marketing' THEN "order_id" IS NULL AND "design_id" IS NULL
           ELSE "order_id" IS NOT NULL AND "design_id" IS NULL
         END);
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_link_check"
  CHECK (num_nonnulls("order_link_id", "design_link_id") <= 1 AND ("kind" = 'marketing') = ("opt_out_hash" IS NOT NULL));
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_body_check" CHECK (char_length("body") BETWEEN 1 AND 1000);
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_attempts_check" CHECK ("attempts" BETWEEN 0 AND 10);
ALTER TABLE "outbound_messages" ADD CONSTRAINT "outbound_messages_provider_check" CHECK ("provider_ref" IS NULL OR "provider" IS NOT NULL);
