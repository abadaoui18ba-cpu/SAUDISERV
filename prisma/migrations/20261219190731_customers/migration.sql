-- CreateEnum
CREATE TYPE "customer_channel" AS ENUM ('whatsapp', 'sms', 'receipt');

-- CreateEnum
CREATE TYPE "profile_relation" AS ENUM ('self', 'son', 'father', 'brother', 'relative', 'size');

-- CreateEnum
CREATE TYPE "measurement_source" AS ENUM ('body', 'sample', 'quick', 'estimate');

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "mobile" TEXT,
    "home_branch_id" UUID NOT NULL,
    "vip" BOOLEAN NOT NULL DEFAULT false,
    "channel" "customer_channel" NOT NULL DEFAULT 'whatsapp',
    "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
    "marketing_consent_at" TIMESTAMPTZ(3),
    "notes" TEXT,
    "is_company" BOOLEAN NOT NULL DEFAULT false,
    "vat_number" TEXT,
    "po_number" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_profiles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "customer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "relation" "profile_relation" NOT NULL,
    "birth_year" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "measurement_sets" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "profile_id" UUID NOT NULL,
    "taken_by_id" UUID NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" "measurement_source" NOT NULL,
    "length" INTEGER NOT NULL,
    "shoulder" INTEGER NOT NULL,
    "sleeve" INTEGER NOT NULL,
    "chest" INTEGER NOT NULL,
    "waist" INTEGER NOT NULL,
    "hip" INTEGER NOT NULL,
    "neck" INTEGER NOT NULL,
    "cuff" INTEGER NOT NULL,
    "hem" INTEGER NOT NULL,

    CONSTRAINT "measurement_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "access_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "staff_id" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,

    CONSTRAINT "access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customers_tenant_id_updated_at_idx" ON "customers"("tenant_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_id_key" ON "customers"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenant_id_mobile_key" ON "customers"("tenant_id", "mobile");

-- CreateIndex
CREATE INDEX "customer_profiles_tenant_id_customer_id_sort_order_idx" ON "customer_profiles"("tenant_id", "customer_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "customer_profiles_tenant_id_id_key" ON "customer_profiles"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "measurement_sets_tenant_id_profile_id_taken_at_idx" ON "measurement_sets"("tenant_id", "profile_id", "taken_at");

-- CreateIndex
CREATE UNIQUE INDEX "measurement_sets_tenant_id_id_key" ON "measurement_sets"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "access_logs_tenant_id_customer_id_at_idx" ON "access_logs"("tenant_id", "customer_id", "at");

-- CreateIndex
CREATE INDEX "access_logs_tenant_id_at_idx" ON "access_logs"("tenant_id", "at");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenant_id_home_branch_id_fkey" FOREIGN KEY ("tenant_id", "home_branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_tenant_id_customer_id_fkey" FOREIGN KEY ("tenant_id", "customer_id") REFERENCES "customers"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_tenant_id_profile_id_fkey" FOREIGN KEY ("tenant_id", "profile_id") REFERENCES "customer_profiles"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_tenant_id_taken_by_id_fkey" FOREIGN KEY ("tenant_id", "taken_by_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_tenant_id_staff_id_fkey" FOREIGN KEY ("tenant_id", "staff_id") REFERENCES "staff"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Row-level security: each table is visible only in its shop's context.
SELECT app_enable_tenant_rls('customers');
SELECT app_enable_tenant_rls('customer_profiles');
SELECT app_enable_tenant_rls('measurement_sets');
SELECT app_enable_tenant_rls('access_logs');

-- Measures are whole millimetres between 10 and 250 cm (src/domain/measurements.ts).
ALTER TABLE "measurement_sets" ADD CONSTRAINT "measurement_sets_range_check" CHECK (
  "length" BETWEEN 100 AND 2500 AND "shoulder" BETWEEN 100 AND 2500 AND "sleeve" BETWEEN 100 AND 2500
  AND "chest" BETWEEN 100 AND 2500 AND "waist" BETWEEN 100 AND 2500 AND "hip" BETWEEN 100 AND 2500
  AND "neck" BETWEEN 100 AND 2500 AND "cuff" BETWEEN 100 AND 2500 AND "hem" BETWEEN 100 AND 2500
);
