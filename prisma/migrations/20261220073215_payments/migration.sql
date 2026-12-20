-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "order_event_kind" ADD VALUE 'paid';
ALTER TYPE "order_event_kind" ADD VALUE 'handed_over';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "delivered_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "cash_closes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "opening_float" INTEGER NOT NULL,
    "cash_in" INTEGER NOT NULL,
    "cash_out" INTEGER NOT NULL,
    "mada" INTEGER NOT NULL,
    "bank" INTEGER NOT NULL,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER NOT NULL,
    "difference" INTEGER NOT NULL,
    "kept" INTEGER NOT NULL,
    "reason" TEXT,
    "staff_id" UUID NOT NULL,

    CONSTRAINT "cash_closes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_close_payments" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "close_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,

    CONSTRAINT "cash_close_payments_pkey" PRIMARY KEY ("tenant_id","payment_id")
);

-- CreateIndex
CREATE INDEX "cash_closes_tenant_id_branch_id_at_idx" ON "cash_closes"("tenant_id", "branch_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "cash_closes_tenant_id_id_key" ON "cash_closes"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_closes_tenant_id_branch_id_day_key" ON "cash_closes"("tenant_id", "branch_id", "day");

-- CreateIndex
CREATE INDEX "cash_close_payments_tenant_id_close_id_idx" ON "cash_close_payments"("tenant_id", "close_id");

-- AddForeignKey
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_payments" ADD CONSTRAINT "cash_close_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_payments" ADD CONSTRAINT "cash_close_payments_tenant_id_close_id_fkey" FOREIGN KEY ("tenant_id", "close_id") REFERENCES "cash_closes"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_payments" ADD CONSTRAINT "cash_close_payments_tenant_id_payment_id_fkey" FOREIGN KEY ("tenant_id", "payment_id") REFERENCES "payments"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- The cash close and the payments it covered: shop tables like the others.
SELECT app_enable_tenant_rls('cash_closes');
SELECT app_enable_tenant_rls('cash_close_payments');

-- Amounts in halalas (src/domain/payment.ts).
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_amounts_check"
  CHECK ("opening_float" >= 0 AND "cash_in" >= 0 AND "cash_out" >= 0 AND "counted" >= 0 AND "kept" BETWEEN 0 AND "counted"
         AND "expected" = "opening_float" + "cash_in" - "cash_out" AND "difference" = "counted" - "expected");
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_reason_check"
  CHECK (("difference" = 0 OR "reason" IS NOT NULL) AND ("reason" IS NULL OR char_length("reason") BETWEEN 1 AND 200));
-- A cancelled order is never handed over.
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivered_check" CHECK ("delivered_at" IS NULL OR "cancelled_at" IS NULL);
