-- E-invoicing with ZATCA, the first business module (docs/modules-architecture.md, decisions 393 to 402):
-- the showrooms connected to its platform, where each invoice stands there, the documents stamped for it
-- and what ZATCA answered. Nothing of it shows while ZATCA_ENV is unset. A company's address in parts and
-- its registration number are the customer's own.

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "cr_number" TEXT,
ADD COLUMN     "national_address" JSONB;

-- CreateTable
CREATE TABLE "einv_units" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "branch_id" UUID NOT NULL,
    "environment" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "seller" JSONB NOT NULL,
    "key_sealed" TEXT NOT NULL,
    "secret_sealed" TEXT NOT NULL,
    "certificate" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "connected_at" TIMESTAMPTZ(3) NOT NULL,
    "renewed_at" TIMESTAMPTZ(3),
    "counter" INTEGER NOT NULL DEFAULT 0,
    "last_hash" TEXT,
    "sending_until" TIMESTAMPTZ(3),

    CONSTRAINT "einv_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "einv_invoices" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "invoice_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "kind" "invoice_kind" NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL,
    "code" TEXT,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "document_id" UUID,
    "counter" INTEGER,
    "tries" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "accepted_at" TIMESTAMPTZ(3),

    CONSTRAINT "einv_invoices_pkey" PRIMARY KEY ("tenant_id","invoice_id")
);

-- CreateTable
CREATE TABLE "einv_documents" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "invoice_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "uuid" UUID NOT NULL,
    "counter" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "previous_hash" TEXT NOT NULL,
    "xml" TEXT NOT NULL,
    "qr" TEXT NOT NULL,
    "seller_line" TEXT NOT NULL,
    "buyer" JSONB,
    "stamped_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "einv_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "einv_answers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "document_id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "status" INTEGER NOT NULL,
    "accepted" BOOLEAN NOT NULL,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "cleared_xml" TEXT,
    "qr" TEXT,

    CONSTRAINT "einv_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "einv_units_tenant_id_id_key" ON "einv_units"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "einv_units_tenant_id_branch_id_environment_key" ON "einv_units"("tenant_id", "branch_id", "environment");

-- CreateIndex
CREATE INDEX "einv_invoices_tenant_id_state_idx" ON "einv_invoices"("tenant_id", "state");

-- CreateIndex
CREATE INDEX "einv_invoices_tenant_id_unit_id_counter_idx" ON "einv_invoices"("tenant_id", "unit_id", "counter");

-- CreateIndex
CREATE INDEX "einv_documents_tenant_id_invoice_id_idx" ON "einv_documents"("tenant_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "einv_documents_tenant_id_id_key" ON "einv_documents"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "einv_documents_tenant_id_unit_id_counter_key" ON "einv_documents"("tenant_id", "unit_id", "counter");

-- CreateIndex
CREATE INDEX "einv_answers_tenant_id_document_id_idx" ON "einv_answers"("tenant_id", "document_id");

-- CreateIndex
CREATE UNIQUE INDEX "einv_answers_tenant_id_id_key" ON "einv_answers"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "einv_units" ADD CONSTRAINT "einv_units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_units" ADD CONSTRAINT "einv_units_tenant_id_branch_id_fkey" FOREIGN KEY ("tenant_id", "branch_id") REFERENCES "branches"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_invoices" ADD CONSTRAINT "einv_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_invoices" ADD CONSTRAINT "einv_invoices_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "invoices"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_invoices" ADD CONSTRAINT "einv_invoices_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "einv_units"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_documents" ADD CONSTRAINT "einv_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_documents" ADD CONSTRAINT "einv_documents_tenant_id_invoice_id_fkey" FOREIGN KEY ("tenant_id", "invoice_id") REFERENCES "einv_invoices"("tenant_id", "invoice_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_documents" ADD CONSTRAINT "einv_documents_tenant_id_unit_id_fkey" FOREIGN KEY ("tenant_id", "unit_id") REFERENCES "einv_units"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_answers" ADD CONSTRAINT "einv_answers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "einv_answers" ADD CONSTRAINT "einv_answers_tenant_id_document_id_fkey" FOREIGN KEY ("tenant_id", "document_id") REFERENCES "einv_documents"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Shop tables like the others.
SELECT app_enable_tenant_rls('einv_units');
SELECT app_enable_tenant_rls('einv_invoices');
SELECT app_enable_tenant_rls('einv_documents');
SELECT app_enable_tenant_rls('einv_answers');

ALTER TABLE "einv_units" ADD CONSTRAINT "einv_units_environment_check" CHECK ("environment" IN ('sandbox', 'simulation', 'production'));
ALTER TABLE "einv_units" ADD CONSTRAINT "einv_units_counter_check" CHECK ("counter" >= 0 AND ("counter" = 0) = ("last_hash" IS NULL));
ALTER TABLE "einv_invoices" ADD CONSTRAINT "einv_invoices_state_check" CHECK ("state" IN ('held', 'waiting', 'reported', 'cleared', 'refused'));

-- A unit's counter only goes up, one at a time, whatever the app does: ZATCA forbids setting it back.
CREATE FUNCTION app_einv_counter_goes_up() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."counter" < OLD."counter" OR NEW."counter" > OLD."counter" + 1 OR (NEW."counter" = OLD."counter" AND NEW."last_hash" IS DISTINCT FROM OLD."last_hash") THEN
    RAISE EXCEPTION 'The counter of unit % goes up by one, with its fingerprint', OLD."id";
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "einv_units_counter_goes_up" BEFORE UPDATE ON "einv_units" FOR EACH ROW EXECUTE FUNCTION app_einv_counter_goes_up();
