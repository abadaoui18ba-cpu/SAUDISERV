-- CreateEnum
CREATE TYPE "invoice_type" AS ENUM ('invoice', 'credit_note');

-- CreateEnum
CREATE TYPE "invoice_kind" AS ENUM ('simplified', 'standard');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_event_kind" ADD VALUE 'invoiced';
ALTER TYPE "order_event_kind" ADD VALUE 'credited';
ALTER TYPE "order_event_kind" ADD VALUE 'receipt_sent';
ALTER TYPE "order_event_kind" ADD VALUE 'receipt_stopped';

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "address" TEXT,
ADD COLUMN     "deleted_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "type" "invoice_type" NOT NULL,
    "kind" "invoice_kind" NOT NULL,
    "number" INTEGER NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "order_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "invoice_id" UUID,
    "reason" TEXT,
    "net" INTEGER NOT NULL,
    "vat" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "seller" JSONB NOT NULL,
    "buyer" JSONB,
    "lines" JSONB NOT NULL,
    "qr" TEXT NOT NULL,
    "staff_id" UUID NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_links" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "token_hash" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "opened_at" TIMESTAMPTZ(3),

    CONSTRAINT "order_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invoices_tenant_id_issued_at_idx" ON "invoices"("tenant_id", "issued_at");

-- CreateIndex
CREATE INDEX "invoices_tenant_id_order_id_idx" ON "invoices"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "invoices_tenant_id_invoice_id_idx" ON "invoices"("tenant_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenant_id_id_key" ON "invoices"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenant_id_type_number_key" ON "invoices"("tenant_id", "type", "number");

-- CreateIndex
CREATE UNIQUE INDEX "order_links_token_hash_key" ON "order_links"("token_hash");

-- CreateIndex
CREATE INDEX "order_links_tenant_id_order_id_idx" ON "order_links"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "order_links_tenant_id_id_key" ON "order_links"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "invoices"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_links" ADD CONSTRAINT "order_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_links" ADD CONSTRAINT "order_links_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_links" ADD CONSTRAINT "order_links_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Invoices and credit notes, and the customer's order links: shop tables like the others.
SELECT app_enable_tenant_rls('invoices');
SELECT app_enable_tenant_rls('order_links');

-- The customer's receipt link. Like link_by_token, its page knows only the token: the link module
-- sets app.link_token_hash (the SHA-256 of the token from the address) in its own transaction and
-- may then read that one row, to learn the shop. Read-only.
CREATE POLICY order_link_by_token ON "order_links" FOR SELECT
  USING (token_hash = app_current_link_token_hash());

-- Amounts in halalas (src/domain/invoice.ts): before VAT and the VAT make the total.
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_amounts_check" CHECK ("total" > 0 AND "vat" >= 0 AND "net" >= 0 AND "net" + "vat" = "total");
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_number_check" CHECK ("number" >= 1);
-- A credit note names its invoice and why it was issued; an invoice does neither.
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_credit_check"
  CHECK (("type" = 'credit_note') = ("invoice_id" IS NOT NULL) AND ("type" = 'credit_note') = ("reason" IS NOT NULL)
         AND ("reason" IS NULL OR char_length("reason") BETWEEN 1 AND 200));
-- A tax invoice, and its credit note, name the company it is for.
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_buyer_check" CHECK (("kind" = 'standard') = ("buyer" IS NOT NULL));
-- An invoice is credited once, in full (src/server/invoices.ts).
CREATE UNIQUE INDEX "invoices_credited_once" ON "invoices" ("tenant_id", "invoice_id") WHERE "type" = 'credit_note';

ALTER TABLE "order_links" ADD CONSTRAINT "order_links_expiry_check" CHECK ("expires_at" > "created_at");
ALTER TABLE "customers" ADD CONSTRAINT "customers_address_check" CHECK ("address" IS NULL OR char_length("address") BETWEEN 1 AND 200);
