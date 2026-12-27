-- Accounts (decisions 459 to 470): the section's own tables, and more reasons for cash to leave a drawer. The ledger,
-- what the shop spent, money that changed places, the months closed, reminders of what is owed, and the figures the
-- owner types where no section knows them.

-- CreateTable
CREATE TABLE "books_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "source" TEXT NOT NULL,
    "source_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "account" TEXT NOT NULL,
    "branch_id" UUID,
    "amount" INTEGER NOT NULL,
    "base" INTEGER NOT NULL DEFAULT 0,
    "ref" TEXT,
    "name_ar" TEXT,
    "name_en" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_expenses" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "what" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "vat" INTEGER NOT NULL,
    "method" "payment_method" NOT NULL,
    "drawer_id" UUID,
    "branch_id" UUID,
    "day" DATE NOT NULL,
    "monthly" BOOLEAN NOT NULL DEFAULT false,
    "series_id" UUID,
    "staff_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "books_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_moves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "account" TEXT NOT NULL,
    "drawer_id" UUID,
    "why" TEXT,
    "day" DATE NOT NULL,
    "staff_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "books_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_closes" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "month" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staff_id" UUID NOT NULL,
    "reopened_at" TIMESTAMPTZ(3),

    CONSTRAINT "books_closes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_reminders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "order_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_figures" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "cloth" INTEGER,
    "work" INTEGER,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "books_figures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "books_lines_tenant_id_source_source_id_idx" ON "books_lines"("tenant_id", "source", "source_id");

-- CreateIndex
CREATE INDEX "books_lines_tenant_id_day_idx" ON "books_lines"("tenant_id", "day");

-- CreateIndex
CREATE INDEX "books_lines_tenant_id_account_idx" ON "books_lines"("tenant_id", "account");

-- CreateIndex
CREATE UNIQUE INDEX "books_lines_tenant_id_id_key" ON "books_lines"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "books_expenses_tenant_id_day_idx" ON "books_expenses"("tenant_id", "day");

-- CreateIndex
CREATE INDEX "books_expenses_tenant_id_series_id_idx" ON "books_expenses"("tenant_id", "series_id");

-- CreateIndex
CREATE UNIQUE INDEX "books_expenses_tenant_id_id_key" ON "books_expenses"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "books_moves_tenant_id_day_idx" ON "books_moves"("tenant_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "books_moves_tenant_id_id_key" ON "books_moves"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "books_closes_tenant_id_month_idx" ON "books_closes"("tenant_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "books_closes_tenant_id_id_key" ON "books_closes"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "books_reminders_tenant_id_order_id_idx" ON "books_reminders"("tenant_id", "order_id");

-- CreateIndex
CREATE UNIQUE INDEX "books_reminders_tenant_id_id_key" ON "books_reminders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "books_figures_tenant_id_key" ON "books_figures"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "books_figures_tenant_id_id_key" ON "books_figures"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "books_lines" ADD CONSTRAINT "books_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_lines" ADD CONSTRAINT "books_lines_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_tenant_id_drawer_id_fkey" FOREIGN KEY ("tenant_id", "drawer_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_tenant_id_series_id_fkey" FOREIGN KEY ("tenant_id", "series_id") REFERENCES "books_expenses"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_moves" ADD CONSTRAINT "books_moves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_moves" ADD CONSTRAINT "books_moves_tenant_id_drawer_id_fkey" FOREIGN KEY ("tenant_id", "drawer_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_moves" ADD CONSTRAINT "books_moves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_closes" ADD CONSTRAINT "books_closes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_closes" ADD CONSTRAINT "books_closes_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_reminders" ADD CONSTRAINT "books_reminders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_reminders" ADD CONSTRAINT "books_reminders_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_reminders" ADD CONSTRAINT "books_reminders_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_figures" ADD CONSTRAINT "books_figures_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

SELECT app_enable_tenant_rls('books_lines');
SELECT app_enable_tenant_rls('books_expenses');
SELECT app_enable_tenant_rls('books_moves');
SELECT app_enable_tenant_rls('books_closes');
SELECT app_enable_tenant_rls('books_reminders');
SELECT app_enable_tenant_rls('books_figures');

-- Cash taken to the bank leaves the drawer, and so does what the owner took for themselves; what they put in comes into it.
ALTER TABLE "drawer_moves" DROP CONSTRAINT "drawer_moves_kind_check";
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_kind_check" CHECK ("kind" IN ('supplier', 'advance', 'wage', 'expense', 'deposit', 'owner') AND "amount" <> 0);

-- What src/domain/ledger.ts and src/domain/modules/books let in.
ALTER TABLE "books_lines" ADD CONSTRAINT "books_lines_check" CHECK (
  ("amount" <> 0 OR "base" <> 0) AND ("base" = 0 OR "account" IN ('vatIn', 'vatOut'))
  AND "source" IN ('order', 'order_off', 'invoice', 'payment', 'close', 'bill', 'supplier_paid', 'wages', 'wage_paid', 'advance', 'stock_loss', 'expense', 'move', 'used')
  AND "account" IN ('cash', 'bank', 'customers', 'advances', 'stock', 'vatIn', 'suppliers', 'vatOut', 'vatPaid', 'wagesDue', 'insuranceDue', 'owner', 'sales', 'cloth', 'wages', 'insurance',
    'rent', 'power', 'gov', 'fix', 'ads', 'fees', 'other', 'loss', 'till')
);
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_check" CHECK (
  "kind" IN ('rent', 'power', 'gov', 'fix', 'ads', 'fees', 'cloth', 'supplies', 'pay', 'insurance', 'vat', 'other') AND "amount" > 0 AND "vat" >= 0 AND "vat" < "amount"
  AND ("vat" = 0 OR "kind" NOT IN ('gov', 'pay', 'insurance', 'vat')) AND ("drawer_id" IS NULL OR "method" = 'cash')
);
ALTER TABLE "books_moves" ADD CONSTRAINT "books_moves_check" CHECK (
  "kind" IN ('deposit', 'withdraw', 'took', 'gave', 'right') AND "account" IN ('bank', 'cash') AND ("drawer_id" IS NULL OR "account" = 'cash')
  AND ("amount" > 0 OR ("kind" = 'right' AND "drawer_id" IS NULL)) AND ("kind" = 'right') = ("why" IS NOT NULL) AND "why" IN ('owner', 'fees', 'unknown') AND ("kind" <> 'deposit' OR "account" = 'cash')
);
ALTER TABLE "books_closes" ADD CONSTRAINT "books_closes_month_check" CHECK ("month" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$');
-- A month is closed once; one opened again leaves its place to the next.
CREATE UNIQUE INDEX "books_closes_month_key" ON "books_closes"("tenant_id", "month") WHERE "reopened_at" IS NULL;
ALTER TABLE "books_figures" ADD CONSTRAINT "books_figures_check" CHECK ("cloth" >= 0 AND "work" >= 0);

-- Whatever writes in the ledger writes whole entries: each paper's lines, on each day, add up to nothing.
CREATE FUNCTION books_lines_balance() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM written GROUP BY tenant_id, source, source_id, day HAVING sum(amount) <> 0) THEN
    RAISE EXCEPTION 'An entry of the ledger does not balance';
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER books_lines_balance AFTER INSERT ON "books_lines"
  REFERENCING NEW TABLE AS written FOR EACH STATEMENT EXECUTE FUNCTION books_lines_balance();
