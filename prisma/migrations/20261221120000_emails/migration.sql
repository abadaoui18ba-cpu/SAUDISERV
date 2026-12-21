-- AlterTable
ALTER TABLE "dev_outbox" ADD COLUMN     "subject" TEXT;

-- CreateTable
CREATE TABLE "email_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "address_hash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),

    CONSTRAINT "email_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_codes_user_id_created_at_idx" ON "email_codes"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "email_codes_email_created_at_idx" ON "email_codes"("email", "created_at");

-- CreateIndex
CREATE INDEX "email_codes_address_hash_created_at_idx" ON "email_codes"("address_hash", "created_at");

-- CreateIndex
CREATE INDEX "email_codes_created_at_idx" ON "email_codes"("created_at");

-- AddForeignKey
ALTER TABLE "email_codes" ADD CONSTRAINT "email_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Emails (decisions 266 to 276). Codes are global, like sign_in_codes: no tenant, no row-level security.
ALTER TABLE "email_codes" ADD CONSTRAINT "email_codes_email_check" CHECK ("email" = lower("email") AND length("email") BETWEEN 3 AND 254);
ALTER TABLE "email_codes" ADD CONSTRAINT "email_codes_attempts_check" CHECK ("attempts" >= 0);

-- A link to choose a new password, asked for on the forgot-password page.
ALTER TABLE "auth_attempts" DROP CONSTRAINT "auth_attempts_kind_check";
ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_kind_check" CHECK ("kind" IN ('password', 'sign_up', 'reset_email'));

-- The development outbox keeps emails beside the texts.
ALTER TABLE "dev_outbox" ADD CONSTRAINT "dev_outbox_channel_check" CHECK ("channel" IN ('sms', 'whatsapp', 'email'));
ALTER TABLE "dev_outbox" ADD CONSTRAINT "dev_outbox_subject_check" CHECK (("channel" = 'email') = ("subject" IS NOT NULL));
