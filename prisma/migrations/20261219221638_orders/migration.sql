-- CreateEnum
CREATE TYPE "order_type" AS ENUM ('new', 'alteration', 'rework', 'bulk');

-- CreateEnum
CREATE TYPE "order_stage" AS ENUM ('new', 'cut', 'sew', 'emb', 'fin', 'qc', 'ready', 'done');

-- CreateEnum
CREATE TYPE "order_event_kind" AS ENUM ('created', 'created_from_design', 'deposit', 'promised_changed', 'fitting_booked', 'fitting_moved', 'fitting_cancelled', 'fitting_done', 'delivery_changed', 'cancelled', 'refunded');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('cash', 'mada', 'bank_transfer');

-- CreateEnum
CREATE TYPE "payment_kind" AS ENUM ('deposit', 'payment', 'refund');

-- CreateEnum
CREATE TYPE "fitting_status" AS ENUM ('booked', 'done', 'cancelled');

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "number" INTEGER NOT NULL,
    "customer_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "type" "order_type" NOT NULL,
    "rush" BOOLEAN NOT NULL DEFAULT false,
    "promised_on" DATE NOT NULL,
    "stage" "order_stage" NOT NULL DEFAULT 'new',
    "total" INTEGER NOT NULL,
    "pickup_code" TEXT NOT NULL,
    "delivery" BOOLEAN NOT NULL DEFAULT false,
    "delivery_note" TEXT,
    "rework_of_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "garment_type_id" UUID NOT NULL,
    "design_id" UUID,
    "design_version" INTEGER,
    "quantity" INTEGER NOT NULL,
    "unit_price" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "needs_embroidery" BOOLEAN NOT NULL,
    "stage" "order_stage" NOT NULL DEFAULT 'new',
    "note" TEXT,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "item_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "order_event_kind" NOT NULL,
    "staff_id" UUID,
    "data" JSONB,
    "note" TEXT,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" "payment_kind" NOT NULL,
    "method" "payment_method" NOT NULL,
    "amount" INTEGER NOT NULL,
    "staff_id" UUID NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fittings" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "status" "fitting_status" NOT NULL DEFAULT 'booked',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fittings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "orders_tenant_id_customer_id_idx" ON "orders"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "orders_tenant_id_stage_promised_on_idx" ON "orders"("tenant_id", "stage", "promised_on");

-- CreateIndex
CREATE INDEX "orders_tenant_id_created_at_idx" ON "orders"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_id_key" ON "orders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_number_key" ON "orders"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "order_items_tenant_id_design_id_idx" ON "order_items"("tenant_id", "design_id");

-- CreateIndex
CREATE INDEX "order_items_tenant_id_stage_idx" ON "order_items"("tenant_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_tenant_id_id_key" ON "order_items"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_tenant_id_order_id_position_key" ON "order_items"("tenant_id", "order_id", "position");

-- CreateIndex
CREATE INDEX "order_events_tenant_id_order_id_at_idx" ON "order_events"("tenant_id", "order_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "order_events_tenant_id_id_key" ON "order_events"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "payments_tenant_id_order_id_idx" ON "payments"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "payments_tenant_id_branch_id_at_idx" ON "payments"("tenant_id", "branch_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_id_key" ON "payments"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "fittings_tenant_id_status_at_idx" ON "fittings"("tenant_id", "status", "at");

-- CreateIndex
CREATE INDEX "fittings_tenant_id_order_id_idx" ON "fittings"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "fittings_tenant_id_id_key" ON "fittings"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_profile_id_fkey" FOREIGN KEY ("tenant_id", "profile_id") REFERENCES "customer_profiles"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_rework_of_id_fkey" FOREIGN KEY ("tenant_id", "rework_of_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_garment_type_id_fkey" FOREIGN KEY ("tenant_id", "garment_type_id") REFERENCES "garment_types"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_design_id_fkey" FOREIGN KEY ("tenant_id", "design_id") REFERENCES "designs"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fittings" ADD CONSTRAINT "fittings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fittings" ADD CONSTRAINT "fittings_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row-level security: each table is visible only in its shop's context.
SELECT app_enable_tenant_rls('orders');
SELECT app_enable_tenant_rls('order_items');
SELECT app_enable_tenant_rls('order_events');
SELECT app_enable_tenant_rls('payments');
SELECT app_enable_tenant_rls('fittings');

-- Numbers, quantities and money (halalas) within the limits of src/domain/order.ts.
ALTER TABLE "orders" ADD CONSTRAINT "orders_number_check" CHECK ("number" >= 1);
ALTER TABLE "orders" ADD CONSTRAINT "orders_total_check" CHECK ("total" BETWEEN 0 AND 1000000000);
ALTER TABLE "orders" ADD CONSTRAINT "orders_pickup_code_check" CHECK ("pickup_code" ~ '^[0-9]{4}$');
ALTER TABLE "orders" ADD CONSTRAINT "orders_cancel_check" CHECK (("cancelled_at" IS NULL) = ("cancel_reason" IS NULL));
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_quantity_check" CHECK ("quantity" BETWEEN 1 AND 500 AND "position" >= 1);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_price_check" CHECK ("unit_price" >= 0 AND "total" = "unit_price" * "quantity");
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_design_check" CHECK (("design_id" IS NULL) = ("design_version" IS NULL));
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_embroidery_check" CHECK ("stage" <> 'emb' OR "needs_embroidery");
-- Money in is positive, money given back negative.
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_check" CHECK (CASE WHEN "kind" = 'refund' THEN "amount" < 0 ELSE "amount" > 0 END);

-- One fitting booked at a time per order.
CREATE UNIQUE INDEX "fittings_one_booked" ON "fittings" ("tenant_id", "order_id") WHERE "status" = 'booked';
