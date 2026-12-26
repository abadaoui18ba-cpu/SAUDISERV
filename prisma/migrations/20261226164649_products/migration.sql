-- What a shop sells beside what it makes (decisions 487 to 500): its products, their sizes, what each branch has of
-- them, what moved and what they cost; and the sales at the counter, which are orders handed over at once.

-- AlterTable
ALTER TABLE "buy_lines" ADD COLUMN     "goods_id" UUID;

-- AlterTable
ALTER TABLE "buy_moves" ADD COLUMN     "shelf_move_id" UUID;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "walk_in" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "counter" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "instead_of_id" UUID,
ADD COLUMN     "with_order_id" UUID;

-- CreateTable
CREATE TABLE "retail_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "group" TEXT NOT NULL,
    "ready" TEXT,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "unit" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "min" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "retail_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retail_costs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "item_id" UUID NOT NULL,
    "since" TIMESTAMPTZ(3) NOT NULL,
    "move_id" UUID,
    "each" INTEGER,
    "cost" INTEGER,

    CONSTRAINT "retail_costs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retail_sizes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "item_id" UUID NOT NULL,
    "label" TEXT,
    "code" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,

    CONSTRAINT "retail_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retail_shelf" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "size_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "left" INTEGER NOT NULL DEFAULT 0,
    "known_since" TIMESTAMPTZ(3),
    "counted_at" TIMESTAMPTZ(3),

    CONSTRAINT "retail_shelf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retail_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "size_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "item_id" UUID,
    "reason" TEXT,
    "pair_id" UUID,
    "ref" TEXT,
    "staff_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sold_at" TIMESTAMPTZ(3),

    CONSTRAINT "retail_moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "retail_items_tenant_id_id_key" ON "retail_items"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "retail_costs_tenant_id_item_id_since_idx" ON "retail_costs"("tenant_id", "item_id", "since");

-- CreateIndex
CREATE UNIQUE INDEX "retail_costs_tenant_id_id_key" ON "retail_costs"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "retail_costs_tenant_id_move_id_key" ON "retail_costs"("tenant_id", "move_id");

-- CreateIndex
CREATE INDEX "retail_sizes_tenant_id_item_id_idx" ON "retail_sizes"("tenant_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "retail_sizes_tenant_id_id_key" ON "retail_sizes"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "retail_shelf_tenant_id_branch_id_idx" ON "retail_shelf"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "retail_shelf_tenant_id_id_key" ON "retail_shelf"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "retail_shelf_tenant_id_size_id_branch_id_key" ON "retail_shelf"("tenant_id", "size_id", "branch_id");

-- CreateIndex
CREATE INDEX "retail_moves_tenant_id_size_id_at_idx" ON "retail_moves"("tenant_id", "size_id", "at");

-- CreateIndex
CREATE INDEX "retail_moves_tenant_id_item_id_idx" ON "retail_moves"("tenant_id", "item_id");

-- CreateIndex
CREATE INDEX "retail_moves_tenant_id_at_idx" ON "retail_moves"("tenant_id", "at");

-- CreateIndex
CREATE UNIQUE INDEX "retail_moves_tenant_id_id_key" ON "retail_moves"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "buy_lines_tenant_id_goods_id_idx" ON "buy_lines"("tenant_id", "goods_id");

-- CreateIndex
CREATE INDEX "orders_tenant_id_with_order_id_idx" ON "orders"("tenant_id", "with_order_id");

-- CreateIndex
CREATE INDEX "orders_tenant_id_instead_of_id_idx" ON "orders"("tenant_id", "instead_of_id");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_with_order_id_fkey" FOREIGN KEY ("tenant_id", "with_order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_instead_of_id_fkey" FOREIGN KEY ("tenant_id", "instead_of_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_items" ADD CONSTRAINT "retail_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_costs" ADD CONSTRAINT "retail_costs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_costs" ADD CONSTRAINT "retail_costs_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "retail_items"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_costs" ADD CONSTRAINT "retail_costs_tenant_id_move_id_fkey" FOREIGN KEY ("tenant_id", "move_id") REFERENCES "retail_moves"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_sizes" ADD CONSTRAINT "retail_sizes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_sizes" ADD CONSTRAINT "retail_sizes_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "retail_items"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_shelf" ADD CONSTRAINT "retail_shelf_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_shelf" ADD CONSTRAINT "retail_shelf_tenant_id_size_id_fkey" FOREIGN KEY ("tenant_id", "size_id") REFERENCES "retail_sizes"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_shelf" ADD CONSTRAINT "retail_shelf_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_size_id_fkey" FOREIGN KEY ("tenant_id", "size_id") REFERENCES "retail_sizes"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Shop tables like the others.
SELECT app_enable_tenant_rls('retail_items');
SELECT app_enable_tenant_rls('retail_sizes');
SELECT app_enable_tenant_rls('retail_costs');
SELECT app_enable_tenant_rls('retail_shelf');
SELECT app_enable_tenant_rls('retail_moves');

ALTER TABLE "retail_items" ADD CONSTRAINT "retail_items_check" CHECK ("unit" IN ('piece', 'metre') AND "price" > 0 AND "min" >= 0);
ALTER TABLE "retail_costs" ADD CONSTRAINT "retail_costs_check" CHECK ("cost" >= 0 AND "each" >= 0 AND ("move_id" IS NOT NULL OR "each" IS NOT NULL));
ALTER TABLE "retail_sizes" ADD CONSTRAINT "retail_sizes_check" CHECK (char_length("label") > 0 AND char_length("code") > 0 AND "position" >= 0);
-- A size is there once in its item, and a barcode names one thing of the shop's.
CREATE UNIQUE INDEX "retail_sizes_label_key" ON "retail_sizes"("tenant_id", "item_id", (COALESCE("label", ''))) WHERE "active";
CREATE UNIQUE INDEX "retail_sizes_code_key" ON "retail_sizes"("tenant_id", "code") WHERE "active";

ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_kind_check" CHECK (
  ("kind" IN ('in', 'back', 'start') AND "quantity" > 0) OR ("kind" = 'sold' AND "quantity" < 0) OR ("kind" IN ('count', 'off', 'moved') AND "quantity" <> 0)
);
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_item_check" CHECK (("kind" IN ('sold', 'back')) = ("item_id" IS NOT NULL));
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_reason_check" CHECK (("kind" = 'off') = ("reason" IS NOT NULL) AND "reason" IN ('damaged', 'gift', 'own', 'returned', 'mistake'));
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_pair_check" CHECK (("kind" = 'moved') = ("pair_id" IS NOT NULL));
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_sold_check" CHECK ("sold_at" IS NULL OR ("kind" IN ('sold', 'back') AND "sold_at" <= "at"));

-- What a branch has of a size is the sum of its movements, whatever the app does (decision 489): a movement changes it,
-- and nothing else may (app_stock_left_by_moves() is the stock's). It may go below nothing: a sale isn't stopped by a count.
-- What comes says from when the number means something, unless some was sold before without a count: nobody knows then what was there.
-- A first count says so too, in the app.
CREATE FUNCTION app_retail_moved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "retail_shelf" ("tenant_id", "size_id", "branch_id") VALUES (NEW."tenant_id", NEW."size_id", NEW."branch_id") ON CONFLICT ("tenant_id", "size_id", "branch_id") DO NOTHING;
  UPDATE "retail_shelf"
     SET "left" = "left" + NEW."quantity", "known_since" = CASE WHEN NEW."kind" IN ('in', 'moved') AND NEW."quantity" > 0 AND "left" >= 0 THEN COALESCE("known_since", NEW."at") ELSE "known_since" END
   WHERE "tenant_id" = NEW."tenant_id" AND "size_id" = NEW."size_id" AND "branch_id" = NEW."branch_id";
  RETURN NULL;
END $$;
CREATE TRIGGER "retail_moves_applied" AFTER INSERT ON "retail_moves" FOR EACH ROW EXECUTE FUNCTION app_retail_moved();
CREATE TRIGGER "retail_shelf_left_by_moves" BEFORE INSERT OR UPDATE ON "retail_shelf" FOR EACH ROW EXECUTE FUNCTION app_stock_left_by_moves('left');

-- Only a sale at the counter was made with an order, or in place of another sale; and the page of the sales reads those alone.
ALTER TABLE "orders" ADD CONSTRAINT "orders_counter_check" CHECK ("counter" OR ("with_order_id" IS NULL AND "instead_of_id" IS NULL));
CREATE INDEX "orders_counter_idx" ON "orders"("tenant_id", "created_at") WHERE "counter";

-- One cash customer in a shop, and nobody's number is on it.
ALTER TABLE "customers" ADD CONSTRAINT "customers_walk_in_check" CHECK (NOT "walk_in" OR ("deleted_at" IS NOT NULL AND "mobile" IS NULL));
CREATE UNIQUE INDEX "customers_walk_in_key" ON "customers"("tenant_id") WHERE "walk_in";

ALTER TABLE "buy_lines" ADD CONSTRAINT "buy_lines_goods_check" CHECK ("goods_id" IS NULL OR "kind" = 'other');

-- The accounts: what the products sold cost, and what was spent on some without a purchase order.
ALTER TABLE "books_lines" DROP CONSTRAINT "books_lines_check";
ALTER TABLE "books_lines" ADD CONSTRAINT "books_lines_check" CHECK (
  ("amount" <> 0 OR "base" <> 0) AND ("base" = 0 OR "account" IN ('vatIn', 'vatOut'))
  AND "source" IN ('order', 'order_off', 'invoice', 'payment', 'close', 'bill', 'supplier_paid', 'wages', 'wage_paid', 'advance', 'stock_loss', 'expense', 'move', 'used')
  AND "account" IN ('cash', 'bank', 'customers', 'advances', 'stock', 'vatIn', 'suppliers', 'vatOut', 'vatPaid', 'wagesDue', 'insuranceDue', 'owner', 'sales', 'cloth', 'goods', 'wages', 'insurance',
    'rent', 'power', 'gov', 'fix', 'ads', 'fees', 'other', 'loss', 'till')
);
ALTER TABLE "books_expenses" DROP CONSTRAINT "books_expenses_check";
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_check" CHECK (
  "kind" IN ('rent', 'power', 'gov', 'fix', 'ads', 'fees', 'cloth', 'supplies', 'goods', 'pay', 'insurance', 'vat', 'other') AND "amount" > 0 AND "vat" >= 0 AND "vat" < "amount"
  AND ("vat" = 0 OR "kind" NOT IN ('gov', 'pay', 'insurance', 'vat')) AND ("drawer_id" IS NULL OR "method" = 'cash')
);

-- Khayt's console counts the orders a shop makes; what it sells at the counter isn't one. The rest is as it was.
CREATE OR REPLACE FUNCTION app_admin_shops(only_shop uuid)
  RETURNS TABLE (
    shop_id uuid, name_ar text, name_en text, is_demo boolean, created_at timestamptz, suspended_at timestamptz,
    trial_starts_at timestamptz, trial_ends_at timestamptz, paid_until timestamptz,
    pack_id uuid, pack_points_of_sale integer, pack_workshops integer, pack_team integer, pack_tablets integer,
    owner_id uuid, owner_name text,
    branches integer, points_of_sale integer, workshops integer, team integer, joined integer, tablets integer,
    customers integer, designs integer, orders integer, orders_30 integer, invoices integer, messages_30 integer,
    last_action timestamptz, last_seen timestamptz
  )
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT t.id, t.name_ar, t.name_en, t.is_demo, t.created_at, t.suspended_at,
           t.trial_starts_at, t.trial_ends_at, t.paid_until,
           t.pack_id, t.pack_points_of_sale, t.pack_workshops, t.pack_team, t.pack_tablets,
           o.user_id, o.name_ar,
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active),
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active AND b.kind = 'showroom'),
           (SELECT count(*)::int FROM public.branches b WHERE b.tenant_id = t.id AND b.active AND b.kind = 'workshop'),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active),
           (SELECT count(*)::int FROM public.staff s WHERE s.tenant_id = t.id AND s.active AND s.user_id IS NOT NULL),
           (SELECT count(*)::int FROM public.workshop_devices w WHERE w.tenant_id = t.id AND w.expires_at > now()),
           (SELECT count(*)::int FROM public.customers c WHERE c.tenant_id = t.id AND c.deleted_at IS NULL),
           (SELECT count(*)::int FROM public.designs d WHERE d.tenant_id = t.id),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id AND NOT r.counter),
           (SELECT count(*)::int FROM public.orders r WHERE r.tenant_id = t.id AND NOT r.counter AND r.created_at > now() - interval '30 days'),
           (SELECT count(*)::int FROM public.invoices i WHERE i.tenant_id = t.id AND i.type = 'invoice'),
           (SELECT count(*)::int FROM public.outbound_messages m WHERE m.tenant_id = t.id AND m.sent_at > now() - interval '30 days'),
           (SELECT max(a.at) FROM public.audit_logs a WHERE a.tenant_id = t.id
               AND a.action NOT IN ('shop.paused', 'shop.resumed', 'shop.subscribed', 'shop.trial_extended', 'shop.plan_changed')),
           (SELECT max(x.last_seen_at) FROM public.sessions x WHERE x.active_tenant_id = t.id)
      FROM public.tenants t
      LEFT JOIN LATERAL (
        SELECT s.user_id, s.name_ar FROM public.staff s
         WHERE s.tenant_id = t.id AND s.role = 'owner'
         ORDER BY s.active DESC, s.created_at, s.id
         LIMIT 1
      ) o ON true
     WHERE only_shop IS NULL OR t.id = only_shop
     ORDER BY t.created_at DESC, t.id
  $$;
