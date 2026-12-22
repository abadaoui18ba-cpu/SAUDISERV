-- AlterEnum
ALTER TYPE "order_event_kind" ADD VALUE 'payment_corrected';

-- AlterEnum
ALTER TYPE "payment_kind" ADD VALUE 'correction';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "corrects_id" UUID,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "no_vat" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "saved_sends" (
    "tenant_id" UUID NOT NULL DEFAULT app_current_tenant(),
    "kind" TEXT NOT NULL,
    "key" UUID NOT NULL,
    "print" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_sends_pkey" PRIMARY KEY ("tenant_id","kind","key")
);

-- CreateIndex
CREATE INDEX "saved_sends_tenant_id_created_at_idx" ON "saved_sends"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_tenant_id_corrects_id_key" ON "payments"("tenant_id", "corrects_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_tenant_id_corrects_id_fkey" FOREIGN KEY ("tenant_id", "corrects_id") REFERENCES "payments"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_sends" ADD CONSTRAINT "saved_sends_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- The sends of a form that were saved: a shop table like the others.
SELECT app_enable_tenant_rls('saved_sends');

-- Money in is positive; money given back, or taken back out of the books, is negative. The kinds are
-- compared as text: a value added to an enum can't be used in the transaction that adds it.
ALTER TABLE "payments" DROP CONSTRAINT "payments_amount_check";
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_check"
  CHECK (CASE WHEN "kind"::text IN ('refund', 'correction') THEN "amount" < 0 ELSE "amount" > 0 END);
-- A correction, and nothing else, names the payment it takes back out, and says why.
ALTER TABLE "payments" ADD CONSTRAINT "payments_correction_check"
  CHECK (CASE WHEN "kind"::text = 'correction' THEN "corrects_id" IS NOT NULL AND "note" IS NOT NULL AND char_length("note") BETWEEN 1 AND 200
              ELSE "corrects_id" IS NULL AND "note" IS NULL END);

-- A shop with a VAT number is registered for VAT.
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_no_vat_check" CHECK (NOT ("no_vat" AND "vat_number" IS NOT NULL));
