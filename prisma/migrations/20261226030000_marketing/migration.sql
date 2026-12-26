-- Marketing (decisions 471 to 482): the section's own tables, and what an offer takes off an order's piece. The Eid the
-- shop plans for, the messages its owner wrote for its groups of customers, its offers and its loyalty card, the
-- orders that took one, and the families' occasions.

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "discount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discount_name" JSONB;

-- CreateTable
CREATE TABLE "reach_seasons" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "year" INTEGER NOT NULL,
    "eid" TEXT NOT NULL,
    "last_day" DATE,
    "expected" INTEGER,
    "expected_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reach_seasons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reach_campaigns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "group" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "body_ar" TEXT NOT NULL,
    "body_en" TEXT,
    "people" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stopped_at" TIMESTAMPTZ(3),

    CONSTRAINT "reach_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reach_offers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "kind" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "percent" INTEGER NOT NULL,
    "every" INTEGER,
    "until" DATE,
    "since" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reach_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reach_uses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "offer_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "pieces" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reach_uses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reach_occasions" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "customer_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "pieces" INTEGER NOT NULL,
    "note" TEXT,
    "remind" BOOLEAN NOT NULL,
    "reminded_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reach_occasions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reach_seasons_tenant_id_id_key" ON "reach_seasons"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reach_seasons_tenant_id_year_eid_key" ON "reach_seasons"("tenant_id", "year", "eid");

-- CreateIndex
CREATE INDEX "reach_campaigns_tenant_id_created_at_idx" ON "reach_campaigns"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reach_campaigns_tenant_id_id_key" ON "reach_campaigns"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reach_offers_tenant_id_id_key" ON "reach_offers"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "reach_uses_tenant_id_offer_id_idx" ON "reach_uses"("tenant_id", "offer_id");

-- CreateIndex
CREATE UNIQUE INDEX "reach_uses_tenant_id_id_key" ON "reach_uses"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reach_uses_tenant_id_order_id_key" ON "reach_uses"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "reach_occasions_tenant_id_day_idx" ON "reach_occasions"("tenant_id", "day");

-- CreateIndex
CREATE INDEX "reach_occasions_tenant_id_customer_id_idx" ON "reach_occasions"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "reach_occasions_tenant_id_id_key" ON "reach_occasions"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "reach_seasons" ADD CONSTRAINT "reach_seasons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_campaigns" ADD CONSTRAINT "reach_campaigns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_campaigns" ADD CONSTRAINT "reach_campaigns_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_offers" ADD CONSTRAINT "reach_offers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_uses" ADD CONSTRAINT "reach_uses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_uses" ADD CONSTRAINT "reach_uses_tenant_id_offer_id_fkey" FOREIGN KEY ("tenant_id", "offer_id") REFERENCES "reach_offers"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_uses" ADD CONSTRAINT "reach_uses_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_occasions" ADD CONSTRAINT "reach_occasions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_occasions" ADD CONSTRAINT "reach_occasions_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reach_occasions" ADD CONSTRAINT "reach_occasions_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- An order comes to its pieces' price, less what an offer took off; one without an offer is as it was.
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_price_check";
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_price_check" CHECK ("unit_price" >= 0 AND "discount" >= 0 AND "total" >= 0 AND "total" = "unit_price" * "quantity" - "discount");
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_discount_check" CHECK (("discount" > 0) = ("discount_name" IS NOT NULL));
ALTER TABLE "reach_seasons" ADD CONSTRAINT "reach_seasons_check" CHECK ("eid" IN ('fitr', 'adha') AND "expected" >= 0 AND ("expected" IS NULL) = ("expected_at" IS NULL));
ALTER TABLE "reach_campaigns" ADD CONSTRAINT "reach_campaigns_check" CHECK ("group" IN ('eid', 'kids', 'away', 'winter', 'best', 'all') AND "people" > 0);
ALTER TABLE "reach_offers" ADD CONSTRAINT "reach_offers_check" CHECK (
  "kind" IN ('every', 'family', 'until', 'back', 'card') AND "percent" BETWEEN 1 AND 100
  AND ("kind" IN ('every', 'card')) = ("every" IS NOT NULL) AND "every" BETWEEN 2 AND 20 AND ("kind" <> 'until' OR "until" IS NOT NULL)
);
-- A shop has one loyalty card at a time.
CREATE UNIQUE INDEX "reach_offers_card_key" ON "reach_offers"("tenant_id") WHERE "kind" = 'card' AND "active";
ALTER TABLE "reach_uses" ADD CONSTRAINT "reach_uses_check" CHECK ("pieces" > 0 AND "amount" > 0);
ALTER TABLE "reach_occasions" ADD CONSTRAINT "reach_occasions_check" CHECK ("kind" IN ('wedding', 'graduation', 'other') AND "pieces" > 0);

-- RowLevelSecurity
SELECT app_enable_tenant_rls('reach_seasons');
SELECT app_enable_tenant_rls('reach_campaigns');
SELECT app_enable_tenant_rls('reach_offers');
SELECT app_enable_tenant_rls('reach_uses');
SELECT app_enable_tenant_rls('reach_occasions');
