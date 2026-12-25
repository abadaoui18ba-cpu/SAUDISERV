-- The module "stock" (docs/modules-architecture.md, decisions 405 to 419): cloth by the roll and the dye
-- lot, the cloth of each order, and supplies. Lengths are whole centimetres; supplies are counted in
-- thousandths of their unit.

-- CreateTable
CREATE TABLE "stock_cloths" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "origin" TEXT,
    "supplier" TEXT,
    "cloth" TEXT,
    "colour" TEXT,
    "pattern" TEXT,
    "roll_cm" INTEGER,
    "min_cm" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "counted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_cloths_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_rolls" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "cloth_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "lot" TEXT,
    "length_cm" INTEGER NOT NULL,
    "left_cm" INTEGER NOT NULL DEFAULT 0,
    "price" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_rolls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_items" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "item_id" UUID NOT NULL,
    "source" TEXT,
    "cloth_id" UUID,
    "piece_cm" INTEGER,
    "own_what" TEXT,
    "own_cm" INTEGER,
    "own_at" TIMESTAMPTZ(3),
    "back_cm" INTEGER,
    "back_at" TIMESTAMPTZ(3),
    "cut_at" TIMESTAMPTZ(3),
    "unsaid" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "stock_items_pkey" PRIMARY KEY ("tenant_id","item_id")
);

-- CreateTable
CREATE TABLE "stock_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "roll_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "cm" INTEGER NOT NULL,
    "item_id" UUID,
    "reason" TEXT,
    "staff_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_needs" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "garment_type_id" UUID NOT NULL,
    "cm" INTEGER NOT NULL,
    "steps" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "stock_needs_pkey" PRIMARY KEY ("tenant_id","garment_type_id")
);

-- CreateTable
CREATE TABLE "stock_supplies" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "unit" TEXT NOT NULL,
    "per_thobe" INTEGER NOT NULL DEFAULT 0,
    "min" INTEGER,
    "left" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "counted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_supply_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "supply_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "item_id" UUID,
    "staff_id" UUID,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_supply_moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_cloths_tenant_id_id_key" ON "stock_cloths"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "stock_rolls_tenant_id_cloth_id_idx" ON "stock_rolls"("tenant_id", "cloth_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_rolls_tenant_id_id_key" ON "stock_rolls"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_rolls_tenant_id_number_key" ON "stock_rolls"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "stock_items_tenant_id_cloth_id_idx" ON "stock_items"("tenant_id", "cloth_id");

-- CreateIndex
CREATE INDEX "stock_moves_tenant_id_at_idx" ON "stock_moves"("tenant_id", "at");

-- CreateIndex
CREATE INDEX "stock_moves_tenant_id_roll_id_idx" ON "stock_moves"("tenant_id", "roll_id");

-- CreateIndex
CREATE INDEX "stock_moves_tenant_id_item_id_idx" ON "stock_moves"("tenant_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_moves_tenant_id_id_key" ON "stock_moves"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_supplies_tenant_id_id_key" ON "stock_supplies"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "stock_supply_moves_tenant_id_supply_id_at_idx" ON "stock_supply_moves"("tenant_id", "supply_id", "at");

-- CreateIndex
CREATE INDEX "stock_supply_moves_tenant_id_item_id_idx" ON "stock_supply_moves"("tenant_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_supply_moves_tenant_id_id_key" ON "stock_supply_moves"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "stock_cloths" ADD CONSTRAINT "stock_cloths_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_rolls" ADD CONSTRAINT "stock_rolls_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_rolls" ADD CONSTRAINT "stock_rolls_tenant_id_cloth_id_fkey" FOREIGN KEY ("tenant_id", "cloth_id") REFERENCES "stock_cloths"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_tenant_id_cloth_id_fkey" FOREIGN KEY ("tenant_id", "cloth_id") REFERENCES "stock_cloths"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_tenant_id_roll_id_fkey" FOREIGN KEY ("tenant_id", "roll_id") REFERENCES "stock_rolls"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_needs" ADD CONSTRAINT "stock_needs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_needs" ADD CONSTRAINT "stock_needs_tenant_id_garment_type_id_fkey" FOREIGN KEY ("tenant_id", "garment_type_id") REFERENCES "garment_types"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_supplies" ADD CONSTRAINT "stock_supplies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_tenant_id_supply_id_fkey" FOREIGN KEY ("tenant_id", "supply_id") REFERENCES "stock_supplies"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_tenant_id_item_id_fkey" FOREIGN KEY ("tenant_id", "item_id") REFERENCES "order_items"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Shop tables like the others.
SELECT app_enable_tenant_rls('stock_cloths');
SELECT app_enable_tenant_rls('stock_rolls');
SELECT app_enable_tenant_rls('stock_items');
SELECT app_enable_tenant_rls('stock_moves');
SELECT app_enable_tenant_rls('stock_needs');
SELECT app_enable_tenant_rls('stock_supplies');
SELECT app_enable_tenant_rls('stock_supply_moves');

ALTER TABLE "stock_cloths" ADD CONSTRAINT "stock_cloths_studio_check" CHECK (num_nulls("cloth", "colour", "pattern") IN (0, 3));
ALTER TABLE "stock_cloths" ADD CONSTRAINT "stock_cloths_lengths_check" CHECK ("roll_cm" > 0 AND "min_cm" >= 0);
ALTER TABLE "stock_rolls" ADD CONSTRAINT "stock_rolls_lengths_check" CHECK ("length_cm" > 0 AND "left_cm" >= 0 AND "number" > 0);
ALTER TABLE "stock_rolls" ADD CONSTRAINT "stock_rolls_price_check" CHECK ("price" >= 0);
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_source_check" CHECK ("source" IN ('cloth', 'own', 'none'));
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_cloth_check" CHECK (COALESCE("source" = 'cloth', false) = ("cloth_id" IS NOT NULL));
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_own_check" CHECK (COALESCE("source" = 'own', false) = ("own_cm" IS NOT NULL) AND num_nulls("own_what", "own_cm", "own_at") IN (0, 3));
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_lengths_check" CHECK ("piece_cm" > 0 AND "own_cm" > 0 AND "back_cm" >= 0);
ALTER TABLE "stock_items" ADD CONSTRAINT "stock_items_back_check" CHECK (num_nulls("back_cm", "back_at") IN (0, 2) AND ("back_cm" IS NULL OR "own_cm" IS NOT NULL));
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_kind_check" CHECK (
  ("kind" IN ('in', 'back') AND "cm" > 0) OR ("kind" IN ('cut', 'off') AND "cm" < 0) OR ("kind" = 'count' AND "cm" <> 0)
);
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_item_check" CHECK (("kind" IN ('cut', 'back')) = ("item_id" IS NOT NULL));
ALTER TABLE "stock_moves" ADD CONSTRAINT "stock_moves_reason_check" CHECK (("kind" = 'off') = ("reason" IS NOT NULL) AND "reason" IN ('offcut', 'damaged', 'returned', 'mistake'));
ALTER TABLE "stock_needs" ADD CONSTRAINT "stock_needs_cm_check" CHECK ("cm" > 0);
ALTER TABLE "stock_supplies" ADD CONSTRAINT "stock_supplies_unit_check" CHECK ("unit" IN ('piece', 'metre', 'spool'));
ALTER TABLE "stock_supplies" ADD CONSTRAINT "stock_supplies_quantities_check" CHECK ("per_thobe" >= 0 AND "min" >= 0 AND "left" >= 0);
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_kind_check" CHECK (
  ("kind" IN ('in', 'back') AND "quantity" > 0) OR ("kind" = 'cut' AND "quantity" < 0) OR ("kind" = 'count' AND "quantity" <> 0)
);
ALTER TABLE "stock_supply_moves" ADD CONSTRAINT "stock_supply_moves_item_check" CHECK (("kind" IN ('cut', 'back')) = ("item_id" IS NOT NULL));

-- The orders that were cut and whose roll nobody said yet: few, and asked for on every page of the stock.
CREATE INDEX "stock_items_unsaid_idx" ON "stock_items"("tenant_id") WHERE "unsaid";

-- What is left of a roll, or of a supply, is the sum of its movements, whatever the app does (decision
-- 406): a movement changes it, and nothing else may.
CREATE FUNCTION app_stock_roll_moved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "stock_rolls" SET "left_cm" = "left_cm" + NEW."cm" WHERE "tenant_id" = NEW."tenant_id" AND "id" = NEW."roll_id";
  RETURN NULL;
END $$;
CREATE TRIGGER "stock_moves_applied" AFTER INSERT ON "stock_moves" FOR EACH ROW EXECUTE FUNCTION app_stock_roll_moved();

CREATE FUNCTION app_stock_supply_moved() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "stock_supplies" SET "left" = "left" + NEW."quantity" WHERE "tenant_id" = NEW."tenant_id" AND "id" = NEW."supply_id";
  RETURN NULL;
END $$;
CREATE TRIGGER "stock_supply_moves_applied" AFTER INSERT ON "stock_supply_moves" FOR EACH ROW EXECUTE FUNCTION app_stock_supply_moved();

-- Given the column's name. A new row starts empty, and its first movement brings in what it holds.
CREATE FUNCTION app_stock_left_by_moves() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  now_left integer := (to_jsonb(NEW) ->> TG_ARGV[0])::integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF now_left <> 0 THEN
      RAISE EXCEPTION 'What % holds comes with a movement', TG_TABLE_NAME;
    END IF;
  ELSIF now_left <> (to_jsonb(OLD) ->> TG_ARGV[0])::integer AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'What is left of % changes only with a movement', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "stock_rolls_left_by_moves" BEFORE INSERT OR UPDATE ON "stock_rolls" FOR EACH ROW EXECUTE FUNCTION app_stock_left_by_moves('left_cm');
CREATE TRIGGER "stock_supplies_left_by_moves" BEFORE INSERT OR UPDATE ON "stock_supplies" FOR EACH ROW EXECUTE FUNCTION app_stock_left_by_moves('left');
