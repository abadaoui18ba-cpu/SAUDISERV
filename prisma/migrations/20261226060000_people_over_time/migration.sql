-- People: what changes with time (decisions 483 to 486). A day keeps the hours it was worked by, a month the wage it
-- was worked for, and nobody is absent on a day the shop was closed or before they first checked in.

-- The day the owner said that somebody checks in: their days are judged from their own first check-in on or after it.
ALTER TABLE "team_files" ADD COLUMN "attends_from" DATE;

-- Days of unpaid leave that were still to come when a month was agreed to: the next month puts right what became of them.
ALTER TABLE "team_payslips" ADD COLUMN "unpaid_ahead" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "team_old_hours" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID NOT NULL,
    "until_day" DATE NOT NULL,
    "hours" JSONB NOT NULL,
    "ramadan" JSONB,
    "off_days" INTEGER[],
    "grace" INTEGER NOT NULL,

    CONSTRAINT "team_old_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_old_pays" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "until_month" TEXT NOT NULL,
    "pay" TEXT NOT NULL,
    "basic" INTEGER NOT NULL,
    "housing" INTEGER NOT NULL,
    "other" INTEGER NOT NULL,
    "insurance" TEXT NOT NULL,
    "rate" INTEGER,

    CONSTRAINT "team_old_pays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_closures" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID,
    "kind" TEXT NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,

    CONSTRAINT "team_closures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_old_hours_tenant_id_id_key" ON "team_old_hours"("tenant_id", "id");
CREATE UNIQUE INDEX "team_old_hours_tenant_id_branch_id_until_day_key" ON "team_old_hours"("tenant_id", "branch_id", "until_day");
CREATE UNIQUE INDEX "team_old_pays_tenant_id_id_key" ON "team_old_pays"("tenant_id", "id");
CREATE UNIQUE INDEX "team_old_pays_tenant_id_staff_id_until_month_key" ON "team_old_pays"("tenant_id", "staff_id", "until_month");
CREATE UNIQUE INDEX "team_closures_tenant_id_id_key" ON "team_closures"("tenant_id", "id");
CREATE INDEX "team_closures_tenant_id_to_day_idx" ON "team_closures"("tenant_id", "to_day");

-- AddForeignKey
ALTER TABLE "team_old_hours" ADD CONSTRAINT "team_old_hours_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "team_old_hours" ADD CONSTRAINT "team_old_hours_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "team_old_pays" ADD CONSTRAINT "team_old_pays_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "team_old_pays" ADD CONSTRAINT "team_old_pays_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "team_closures" ADD CONSTRAINT "team_closures_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "team_closures" ADD CONSTRAINT "team_closures_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Row-level security for the new tables.
SELECT app_enable_tenant_rls('team_old_hours');
SELECT app_enable_tenant_rls('team_old_pays');
SELECT app_enable_tenant_rls('team_closures');

-- What src/domain/modules/team lets in.
ALTER TABLE "team_old_hours" ADD CONSTRAINT "team_old_hours_check" CHECK ("grace" BETWEEN 0 AND 60 AND "off_days" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]);
ALTER TABLE "team_old_pays" ADD CONSTRAINT "team_old_pays_check" CHECK (
  "until_month" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND "pay" IN ('month', 'piece') AND "insurance" IN ('saudi', 'saudi_new', 'foreign', 'none') AND "basic" >= 0 AND "housing" >= 0 AND "other" >= 0 AND "rate" > 0
);
ALTER TABLE "team_closures" ADD CONSTRAINT "team_closures_check" CHECK ("kind" IN ('fitr', 'adha', 'national', 'founding', 'other') AND "to_day" >= "from_day");
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_ahead_check" CHECK ("unpaid_ahead" >= 0);
