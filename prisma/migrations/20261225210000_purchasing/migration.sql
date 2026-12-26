-- Purchasing (the module "buy", decisions 431 to 446): suppliers, purchase orders, the goods that arrive,
-- the suppliers' invoices and what they are paid. And cash that leaves a showroom's drawer for something
-- other than an order, which its close counts (decision 441).

-- AlterTable
ALTER TABLE "cash_closes" ADD COLUMN "paid_out" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "stock_supply_moves" ADD COLUMN "reason" TEXT;

-- CreateTable
CREATE TABLE "drawer_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "entity_id" UUID NOT NULL,
    "corrects_id" UUID,
    "staff_id" UUID NOT NULL,

    CONSTRAINT "drawer_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_close_moves" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "close_id" UUID NOT NULL,
    "move_id" UUID NOT NULL,

    CONSTRAINT "cash_close_moves_pkey" PRIMARY KEY ("tenant_id","move_id")
);

-- CreateTable
CREATE TABLE "buy_suppliers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "person" TEXT,
    "mobile" TEXT,
    "place" TEXT,
    "sells" TEXT,
    "vat_number" TEXT,
    "iban" TEXT,
    "credit_days" INTEGER NOT NULL DEFAULT 0,
    "language" "language" NOT NULL DEFAULT 'ar',
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "buy_suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "number" INTEGER NOT NULL,
    "supplier_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "vat_percent" INTEGER NOT NULL,
    "expected_on" DATE NOT NULL,
    "asked_on" DATE,
    "note" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),
    "cut_short" BOOLEAN NOT NULL DEFAULT false,
    "cancelled_at" TIMESTAMPTZ(3),
    "staff_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "buy_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "stock_id" UUID,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "unit" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "content" INTEGER,
    "price" INTEGER,

    CONSTRAINT "buy_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_receipts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staff_id" UUID,
    "their_number" TEXT,
    "bill_id" UUID,
    "no_bill" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "buy_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "line_id" UUID NOT NULL,
    "receipt_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "content" INTEGER,
    "roll" INTEGER,
    "lot" TEXT,
    "reason" TEXT,
    "amount" INTEGER,
    "corrects_id" UUID,
    "staff_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "buy_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_bills" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "supplier_id" UUID NOT NULL,
    "order_id" UUID,
    "kind" TEXT NOT NULL,
    "credits_id" UUID,
    "number" TEXT,
    "day" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "total" INTEGER NOT NULL,
    "vat" INTEGER NOT NULL,
    "note" TEXT,
    "removed_at" TIMESTAMPTZ(3),
    "staff_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "buy_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buy_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "supplier_id" UUID NOT NULL,
    "bill_id" UUID,
    "amount" INTEGER NOT NULL,
    "method" "payment_method" NOT NULL,
    "branch_id" UUID,
    "paid_on" DATE NOT NULL,
    "note" TEXT,
    "corrects_id" UUID,
    "staff_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "buy_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "drawer_moves_tenant_id_branch_id_at_idx" ON "drawer_moves"("tenant_id", "branch_id", "at");

-- CreateIndex
CREATE INDEX "drawer_moves_tenant_id_entity_id_idx" ON "drawer_moves"("tenant_id", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "drawer_moves_tenant_id_id_key" ON "drawer_moves"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "drawer_moves_tenant_id_corrects_id_key" ON "drawer_moves"("tenant_id", "corrects_id");

-- CreateIndex
CREATE INDEX "cash_close_moves_tenant_id_close_id_idx" ON "cash_close_moves"("tenant_id", "close_id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_suppliers_tenant_id_id_key" ON "buy_suppliers"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "buy_orders_tenant_id_supplier_id_idx" ON "buy_orders"("tenant_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_orders_tenant_id_id_key" ON "buy_orders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_orders_tenant_id_number_key" ON "buy_orders"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "buy_lines_tenant_id_order_id_idx" ON "buy_lines"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "buy_lines_tenant_id_stock_id_idx" ON "buy_lines"("tenant_id", "stock_id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_lines_tenant_id_id_key" ON "buy_lines"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "buy_receipts_tenant_id_order_id_idx" ON "buy_receipts"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "buy_receipts_tenant_id_bill_id_idx" ON "buy_receipts"("tenant_id", "bill_id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_receipts_tenant_id_id_key" ON "buy_receipts"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "buy_moves_tenant_id_line_id_idx" ON "buy_moves"("tenant_id", "line_id");

-- CreateIndex
CREATE INDEX "buy_moves_tenant_id_receipt_id_idx" ON "buy_moves"("tenant_id", "receipt_id");

-- CreateIndex
CREATE INDEX "buy_moves_tenant_id_roll_idx" ON "buy_moves"("tenant_id", "roll");

-- CreateIndex
CREATE UNIQUE INDEX "buy_moves_tenant_id_id_key" ON "buy_moves"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_moves_tenant_id_corrects_id_key" ON "buy_moves"("tenant_id", "corrects_id");

-- CreateIndex
CREATE INDEX "buy_bills_tenant_id_supplier_id_idx" ON "buy_bills"("tenant_id", "supplier_id");

-- CreateIndex
CREATE INDEX "buy_bills_tenant_id_order_id_idx" ON "buy_bills"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "buy_bills_tenant_id_credits_id_idx" ON "buy_bills"("tenant_id", "credits_id");

-- CreateIndex
CREATE INDEX "buy_bills_tenant_id_day_idx" ON "buy_bills"("tenant_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "buy_bills_tenant_id_id_key" ON "buy_bills"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "buy_payments_tenant_id_supplier_id_idx" ON "buy_payments"("tenant_id", "supplier_id");

-- CreateIndex
CREATE INDEX "buy_payments_tenant_id_bill_id_idx" ON "buy_payments"("tenant_id", "bill_id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_payments_tenant_id_id_key" ON "buy_payments"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "buy_payments_tenant_id_corrects_id_key" ON "buy_payments"("tenant_id", "corrects_id");

-- AddForeignKey
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_tenant_id_corrects_id_fkey" FOREIGN KEY ("tenant_id", "corrects_id") REFERENCES "drawer_moves"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_moves" ADD CONSTRAINT "cash_close_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_moves" ADD CONSTRAINT "cash_close_moves_tenant_id_close_id_fkey" FOREIGN KEY ("tenant_id", "close_id") REFERENCES "cash_closes"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_close_moves" ADD CONSTRAINT "cash_close_moves_tenant_id_move_id_fkey" FOREIGN KEY ("tenant_id", "move_id") REFERENCES "drawer_moves"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_suppliers" ADD CONSTRAINT "buy_suppliers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "buy_suppliers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "buy_orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_receipts" ADD CONSTRAINT "buy_receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_receipts" ADD CONSTRAINT "buy_receipts_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "buy_orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_receipts" ADD CONSTRAINT "buy_receipts_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_receipts" ADD CONSTRAINT "buy_receipts_tenant_id_bill_id_fkey" FOREIGN KEY ("tenant_id", "bill_id") REFERENCES "buy_bills"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_tenant_id_line_id_fkey" FOREIGN KEY ("tenant_id", "line_id") REFERENCES "buy_lines"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_tenant_id_receipt_id_fkey" FOREIGN KEY ("tenant_id", "receipt_id") REFERENCES "buy_receipts"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_tenant_id_corrects_id_fkey" FOREIGN KEY ("tenant_id", "corrects_id") REFERENCES "buy_moves"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "buy_suppliers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "buy_orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_tenant_id_credits_id_fkey" FOREIGN KEY ("tenant_id", "credits_id") REFERENCES "buy_bills"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_supplier_id_fkey" FOREIGN KEY ("tenant_id", "supplier_id") REFERENCES "buy_suppliers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_bill_id_fkey" FOREIGN KEY ("tenant_id", "bill_id") REFERENCES "buy_bills"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_tenant_id_corrects_id_fkey" FOREIGN KEY ("tenant_id", "corrects_id") REFERENCES "buy_payments"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Row-level security: every table is the shop's alone.
SELECT app_enable_tenant_rls('drawer_moves');
SELECT app_enable_tenant_rls('cash_close_moves');
SELECT app_enable_tenant_rls('buy_suppliers');
SELECT app_enable_tenant_rls('buy_orders');
SELECT app_enable_tenant_rls('buy_lines');
SELECT app_enable_tenant_rls('buy_receipts');
SELECT app_enable_tenant_rls('buy_moves');
SELECT app_enable_tenant_rls('buy_bills');
SELECT app_enable_tenant_rls('buy_payments');

-- What each row may say.
-- A close's figures: what should be in the drawer is also less by what was paid out of it.
ALTER TABLE "cash_closes" DROP CONSTRAINT "cash_closes_amounts_check";
ALTER TABLE "cash_closes" ADD CONSTRAINT "cash_closes_amounts_check"
  CHECK ("opening_float" >= 0 AND "cash_in" >= 0 AND "cash_out" >= 0 AND "paid_out" >= 0 AND "counted" >= 0 AND "kept" BETWEEN 0 AND "counted"
    AND "expected" = "opening_float" + "cash_in" - "cash_out" - "paid_out" AND "difference" = "counted" - "expected");
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_kind_check" CHECK ("kind" IN ('supplier') AND "amount" <> 0);
ALTER TABLE "buy_suppliers" ADD CONSTRAINT "buy_suppliers_credit_check" CHECK ("credit_days" BETWEEN 0 AND 365);
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_number_check" CHECK ("number" > 0 AND "vat_percent" BETWEEN 0 AND 100);
ALTER TABLE "buy_orders" ADD CONSTRAINT "buy_orders_end_check" CHECK (("done_at" IS NULL OR "cancelled_at" IS NULL) AND (NOT "cut_short" OR "done_at" IS NOT NULL));
ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_kind_check" CHECK ("kind" IN ('cloth', 'supply', 'other') AND ("kind" = 'other') = ("stock_id" IS NULL));
ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_unit_check" CHECK ("unit" IN ('roll', 'pack', 'piece', 'metre', 'spool') AND ("kind" <> 'cloth' OR "unit" = 'roll'));
ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_amounts_check" CHECK ("count" > 0 AND "content" > 0 AND "price" >= 0 AND "position" >= 0);
ALTER TABLE "buy_receipts" ADD CONSTRAINT "buy_receipts_bill_check" CHECK (NOT "no_bill" OR "bill_id" IS NULL);
-- A row that takes another back goes the other way.
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_kind_check" CHECK (
  ("kind" = 'in' AND "count" <> 0 AND ("count" > 0) = ("corrects_id" IS NULL))
  OR ("kind" IN ('back', 'swap') AND "count" <> 0 AND ("count" < 0) = ("corrects_id" IS NULL))
  OR ("kind" = 'less' AND "count" = 0)
);
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_amounts_check" CHECK (
  "content" >= 0 AND "roll" > 0 AND ("kind" = 'less') = ("amount" IS NOT NULL) AND "amount" <> 0 AND ("amount" > 0) = ("corrects_id" IS NULL)
);
ALTER TABLE "buy_moves" ADD CONSTRAINT "buy_moves_reason_check" CHECK (("kind" IN ('back', 'swap', 'less')) = ("reason" IS NOT NULL) AND "reason" IN ('colour', 'flaw', 'short', 'other'));
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_kind_check" CHECK ("kind" IN ('invoice', 'credit', 'opening') AND ("credits_id" IS NULL OR "kind" = 'credit'));
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_amounts_check" CHECK ("total" > 0 AND "vat" >= 0 AND "vat" < "total" AND "due_on" >= "day");
ALTER TABLE "buy_payments" ADD CONSTRAINT "buy_payments_check" CHECK ("amount" <> 0 AND ("branch_id" IS NULL OR "method" = 'cash'));

-- An invoice comes once: the same number twice from a supplier is a mistake, unless the first was taken out.
CREATE UNIQUE INDEX "buy_bills_number_key" ON "buy_bills"("tenant_id", "supplier_id", "kind", "number") WHERE "removed_at" IS NULL AND "number" IS NOT NULL;
-- The orders still to come, for the pages that ask what is on the way.
CREATE INDEX "buy_orders_open_idx" ON "buy_orders"("tenant_id") WHERE "done_at" IS NULL AND "cancelled_at" IS NULL;

-- A supply given back to who sold it, or typed by mistake, comes off without an order of a customer's.
-- What didn't go back after all comes in again, for the same reason.
ALTER TABLE "stock_moves" DROP CONSTRAINT "stock_moves_kind_check";
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_kind_check" CHECK (
  ("kind" IN ('in', 'back') AND "cm" > 0) OR ("kind" IN ('cut', 'off') AND "cm" < 0) OR ("kind" = 'count' AND "cm" <> 0) OR ("kind" = 'off' AND "reason" = 'returned' AND "cm" > 0)
);
ALTER TABLE "stock_supply_moves" DROP CONSTRAINT "stock_supply_moves_kind_check";
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_kind_check" CHECK (
  ("kind" IN ('in', 'back') AND "quantity" > 0) OR ("kind" IN ('cut', 'off') AND "quantity" < 0) OR ("kind" = 'count' AND "quantity" <> 0) OR ("kind" = 'off' AND "reason" = 'returned' AND "quantity" > 0)
);
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_reason_check" CHECK (("kind" = 'off') = ("reason" IS NOT NULL) AND "reason" IN ('returned', 'mistake'));
