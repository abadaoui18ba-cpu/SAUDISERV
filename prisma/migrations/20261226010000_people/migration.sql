-- People and pay (decisions 447 to 458): the section's own tables, and more reasons for cash to leave a drawer.
-- A person's file and papers, the branches' hours and zones, the workers' own pages, who came in and went out,
-- leave, advances, and each month's pay as it was agreed to.

-- CreateTable
CREATE TABLE "team_files" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "id_number" TEXT,
    "iban" TEXT,
    "joined_on" DATE,
    "left_on" DATE,
    "pay" TEXT NOT NULL,
    "basic" INTEGER NOT NULL,
    "housing" INTEGER NOT NULL,
    "other" INTEGER NOT NULL,
    "insurance" TEXT NOT NULL,
    "attends" BOOLEAN NOT NULL DEFAULT true,
    "language" TEXT NOT NULL DEFAULT 'ar',
    "leave_halves" INTEGER,
    "leave_on" DATE,
    "advance_monthly" INTEGER,
    "advance_agreed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_papers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "ends_on" DATE NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_papers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_places" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "radius" INTEGER NOT NULL,
    "hours" JSONB NOT NULL,
    "ramadan" JSONB,
    "off_days" INTEGER[],
    "grace" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_places_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_phones" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ(3),
    "bound_at" TIMESTAMPTZ(3),
    "credential_id" TEXT,
    "public_key" TEXT,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "challenge" TEXT,
    "challenge_at" TIMESTAMPTZ(3),
    "last_seen_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "team_phones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_marks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "day" DATE NOT NULL,
    "via" TEXT NOT NULL,
    "distance" INTEGER,
    "accuracy" INTEGER,
    "by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undone_at" TIMESTAMPTZ(3),

    CONSTRAINT "team_marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_leaves" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "state" TEXT NOT NULL,
    "by_worker" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "team_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_asks" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "team_asks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_advances" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "payment_method",
    "branch_id" UUID,
    "day" DATE NOT NULL,
    "payslip_id" UUID,
    "corrects_id" UUID,
    "by_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_adjusts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "staff_id" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "absent_days" INTEGER,
    "overtime_minutes" INTEGER,
    "added" INTEGER NOT NULL DEFAULT 0,
    "added_why" TEXT,
    "taken" INTEGER NOT NULL DEFAULT 0,
    "taken_why" TEXT,
    "no_instalment" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_adjusts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_payrolls" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "month" TEXT NOT NULL,
    "approved_at" TIMESTAMPTZ(3) NOT NULL,
    "undone_at" TIMESTAMPTZ(3),
    "gross" INTEGER NOT NULL,
    "insurance" INTEGER NOT NULL,
    "instalments" INTEGER NOT NULL,
    "taken" INTEGER NOT NULL,
    "net" INTEGER NOT NULL,
    "shop_insurance" INTEGER NOT NULL,

    CONSTRAINT "team_payrolls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_payslips" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "payroll_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "pay" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "basic" INTEGER NOT NULL,
    "housing" INTEGER NOT NULL,
    "other" INTEGER NOT NULL,
    "pieces" INTEGER NOT NULL,
    "rate" INTEGER NOT NULL,
    "piece_pay" INTEGER NOT NULL,
    "overtime_minutes" INTEGER NOT NULL,
    "overtime" INTEGER NOT NULL,
    "absent_days" INTEGER NOT NULL,
    "absence" INTEGER NOT NULL,
    "unpaid_days" INTEGER NOT NULL,
    "unpaid" INTEGER NOT NULL,
    "added" INTEGER NOT NULL,
    "added_why" TEXT,
    "gross" INTEGER NOT NULL,
    "insurance" INTEGER NOT NULL,
    "insurance_rate" INTEGER NOT NULL,
    "instalment" INTEGER NOT NULL,
    "taken" INTEGER NOT NULL,
    "taken_why" TEXT,
    "net" INTEGER NOT NULL,
    "shop_insurance" INTEGER NOT NULL,
    "counted_from" TIMESTAMPTZ(3) NOT NULL,
    "counted_to" TIMESTAMPTZ(3) NOT NULL,
    "paid_on" DATE,
    "paid_method" "payment_method",
    "paid_branch_id" UUID,
    "paid_at" TIMESTAMPTZ(3),

    CONSTRAINT "team_payslips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_files_tenant_id_id_key" ON "team_files"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_files_tenant_id_staff_id_key" ON "team_files"("tenant_id", "staff_id");

-- CreateIndex
CREATE INDEX "team_papers_tenant_id_ends_on_idx" ON "team_papers"("tenant_id", "ends_on");

-- CreateIndex
CREATE UNIQUE INDEX "team_papers_tenant_id_id_key" ON "team_papers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_papers_tenant_id_staff_id_kind_key" ON "team_papers"("tenant_id", "staff_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "team_places_tenant_id_id_key" ON "team_places"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_places_tenant_id_branch_id_key" ON "team_places"("tenant_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_phones_token_hash_key" ON "team_phones"("token_hash");

-- CreateIndex
CREATE INDEX "team_phones_tenant_id_staff_id_idx" ON "team_phones"("tenant_id", "staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_phones_tenant_id_id_key" ON "team_phones"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "team_marks_tenant_id_day_idx" ON "team_marks"("tenant_id", "day");

-- CreateIndex
CREATE INDEX "team_marks_tenant_id_staff_id_day_idx" ON "team_marks"("tenant_id", "staff_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "team_marks_tenant_id_id_key" ON "team_marks"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "team_leaves_tenant_id_staff_id_from_day_idx" ON "team_leaves"("tenant_id", "staff_id", "from_day");

-- CreateIndex
CREATE INDEX "team_leaves_tenant_id_state_idx" ON "team_leaves"("tenant_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "team_leaves_tenant_id_id_key" ON "team_leaves"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "team_asks_tenant_id_state_idx" ON "team_asks"("tenant_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "team_asks_tenant_id_id_key" ON "team_asks"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "team_advances_tenant_id_staff_id_idx" ON "team_advances"("tenant_id", "staff_id");

-- CreateIndex
CREATE INDEX "team_advances_tenant_id_payslip_id_idx" ON "team_advances"("tenant_id", "payslip_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_advances_tenant_id_id_key" ON "team_advances"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_advances_tenant_id_corrects_id_key" ON "team_advances"("tenant_id", "corrects_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_adjusts_tenant_id_id_key" ON "team_adjusts"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_adjusts_tenant_id_staff_id_month_key" ON "team_adjusts"("tenant_id", "staff_id", "month");

-- CreateIndex
CREATE INDEX "team_payrolls_tenant_id_month_idx" ON "team_payrolls"("tenant_id", "month");

-- CreateIndex
CREATE UNIQUE INDEX "team_payrolls_tenant_id_id_key" ON "team_payrolls"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "team_payslips_tenant_id_staff_id_idx" ON "team_payslips"("tenant_id", "staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_payslips_tenant_id_id_key" ON "team_payslips"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "team_payslips_tenant_id_payroll_id_staff_id_key" ON "team_payslips"("tenant_id", "payroll_id", "staff_id");

-- AddForeignKey
ALTER TABLE "team_files" ADD CONSTRAINT "team_files_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_files" ADD CONSTRAINT "team_files_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_papers" ADD CONSTRAINT "team_papers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_papers" ADD CONSTRAINT "team_papers_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_places" ADD CONSTRAINT "team_places_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_places" ADD CONSTRAINT "team_places_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_phones" ADD CONSTRAINT "team_phones_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_phones" ADD CONSTRAINT "team_phones_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_marks" ADD CONSTRAINT "team_marks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_marks" ADD CONSTRAINT "team_marks_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_marks" ADD CONSTRAINT "team_marks_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_marks" ADD CONSTRAINT "team_marks_tenant_id_by_id_fkey" FOREIGN KEY ("tenant_id", "by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_leaves" ADD CONSTRAINT "team_leaves_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_leaves" ADD CONSTRAINT "team_leaves_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_asks" ADD CONSTRAINT "team_asks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_asks" ADD CONSTRAINT "team_asks_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_tenant_id_payslip_id_fkey" FOREIGN KEY ("tenant_id", "payslip_id") REFERENCES "team_payslips"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_tenant_id_by_id_fkey" FOREIGN KEY ("tenant_id", "by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_tenant_id_corrects_id_fkey" FOREIGN KEY ("tenant_id", "corrects_id") REFERENCES "team_advances"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_adjusts" ADD CONSTRAINT "team_adjusts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_adjusts" ADD CONSTRAINT "team_adjusts_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_payrolls" ADD CONSTRAINT "team_payrolls_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_tenant_id_payroll_id_fkey" FOREIGN KEY ("tenant_id", "payroll_id") REFERENCES "team_payrolls"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


SELECT app_enable_tenant_rls('team_files');
SELECT app_enable_tenant_rls('team_papers');
SELECT app_enable_tenant_rls('team_places');
SELECT app_enable_tenant_rls('team_phones');
SELECT app_enable_tenant_rls('team_marks');
SELECT app_enable_tenant_rls('team_leaves');
SELECT app_enable_tenant_rls('team_asks');
SELECT app_enable_tenant_rls('team_advances');
SELECT app_enable_tenant_rls('team_adjusts');
SELECT app_enable_tenant_rls('team_payrolls');
SELECT app_enable_tenant_rls('team_payslips');

-- A worker's page knows only the token in its address, not the shop: src/server/modules/team/phone.ts sets
-- app.worker_token_hash (the SHA-256 of that token) in its own transaction and may then read that one row,
-- to learn the shop. Everything after runs in the shop's context (withTenant). Read-only, like link_by_token.
CREATE FUNCTION app_current_worker_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.worker_token_hash', true), '') $$;

CREATE POLICY worker_by_token ON "team_phones" FOR SELECT
  USING (token_hash = app_current_worker_token_hash());

-- An advance or a wage paid in cash leaves a showroom's drawer as a supplier's payment does (decision 441).
ALTER TABLE "drawer_moves" DROP CONSTRAINT "drawer_moves_kind_check";
ALTER TABLE "drawer_moves" ADD CONSTRAINT "drawer_moves_kind_check" CHECK ("kind" IN ('supplier', 'advance', 'wage', 'expense') AND "amount" <> 0);

-- What src/domain/modules/team lets in.
ALTER TABLE "team_files" ADD CONSTRAINT "team_files_check" CHECK (
  "pay" IN ('month', 'piece') AND "insurance" IN ('saudi', 'saudi_new', 'foreign', 'none') AND "language" IN ('ar', 'en', 'ur', 'bn', 'hi')
  AND "basic" >= 0 AND "housing" >= 0 AND "other" >= 0 AND "id_number" ~ '^[12][0-9]{9}$' AND "left_on" >= "joined_on"
  AND ("leave_halves" IS NULL) = ("leave_on" IS NULL) AND "leave_halves" >= 0 AND "advance_monthly" > 0
);
ALTER TABLE "team_papers" ADD CONSTRAINT "team_papers_kind_check" CHECK ("kind" IN ('iqama', 'work_permit', 'insurance', 'passport', 'contract', 'health', 'licence'));
ALTER TABLE "team_places" ADD CONSTRAINT "team_places_check" CHECK (
  ("lat" IS NULL) = ("lng" IS NULL) AND "lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180 AND "radius" BETWEEN 30 AND 500 AND "grace" BETWEEN 0 AND 60 AND "off_days" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
);
ALTER TABLE "team_phones" ADD CONSTRAINT "team_phones_bound_check" CHECK (("credential_id" IS NULL) = ("public_key" IS NULL) AND ("credential_id" IS NULL) = ("bound_at" IS NULL) AND "counter" >= 0);
ALTER TABLE "team_marks" ADD CONSTRAINT "team_marks_check" CHECK (
  "kind" IN ('in', 'out') AND "via" IN ('phone', 'pin', 'tablet', 'hand') AND "distance" >= 0 AND "accuracy" >= 0 AND ("via" = 'hand') = ("by_id" IS NOT NULL)
);
ALTER TABLE "team_leaves" ADD CONSTRAINT "team_leaves_check" CHECK (
  "kind" IN ('annual', 'sick', 'unpaid', 'other') AND "state" IN ('asked', 'agreed', 'refused', 'cancelled') AND "to_day" >= "from_day" AND ("state" = 'asked') = ("decided_at" IS NULL)
);
ALTER TABLE "team_asks" ADD CONSTRAINT "team_asks_check" CHECK ("amount" > 0 AND "state" IN ('asked', 'agreed', 'refused') AND ("state" = 'asked') = ("decided_at" IS NULL));
-- A row that takes another back goes the other way.
ALTER TABLE "team_advances" ADD CONSTRAINT "team_advances_check" CHECK (
  "amount" <> 0 AND "kind" IN ('given', 'instalment', 'back') AND (("kind" = 'given') = ("amount" > 0)) = ("corrects_id" IS NULL)
  AND ("kind" = 'instalment') = ("payslip_id" IS NOT NULL) AND ("kind" = 'instalment') = ("method" IS NULL) AND ("branch_id" IS NULL OR "method" = 'cash')
);
ALTER TABLE "team_adjusts" ADD CONSTRAINT "team_adjusts_check" CHECK (
  "month" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND "absent_days" BETWEEN 0 AND 31 AND "overtime_minutes" >= 0 AND "added" >= 0 AND "taken" >= 0
  AND ("taken" = 0 OR "taken_why" IS NOT NULL) AND ("added" = 0 OR "added_why" IS NOT NULL)
);
ALTER TABLE "team_payrolls" ADD CONSTRAINT "team_payrolls_check" CHECK ("month" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND "net" = "gross" - "insurance" - "instalments" - "taken");
-- A month is agreed to once; one taken back leaves its place to the next.
CREATE UNIQUE INDEX "team_payrolls_month_key" ON "team_payrolls"("tenant_id", "month") WHERE "undone_at" IS NULL;
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_figures_check" CHECK (
  "gross" = "basic" + "housing" + "other" + "piece_pay" + "overtime" + "added" - "absence" - "unpaid" AND "net" = "gross" - "insurance" - "instalment" - "taken"
  AND "net" >= 0 AND "piece_pay" = "pieces" * "rate" AND "counted_to" >= "counted_from"
);
ALTER TABLE "team_payslips" ADD CONSTRAINT "team_payslips_paid_check" CHECK (
  ("paid_at" IS NULL) = ("paid_on" IS NULL) AND ("paid_at" IS NULL) = ("paid_method" IS NULL) AND ("paid_branch_id" IS NULL OR "paid_method" = 'cash')
);
-- One link of a person's works at a time.
CREATE UNIQUE INDEX "team_phones_live_key" ON "team_phones"("tenant_id", "staff_id") WHERE "revoked_at" IS NULL;
-- What still waits for the owner's answer.
CREATE INDEX "team_leaves_asked_idx" ON "team_leaves"("tenant_id") WHERE "state" = 'asked';
