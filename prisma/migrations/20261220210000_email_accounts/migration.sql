-- AlterTable
ALTER TABLE "admins" DROP CONSTRAINT "admins_pkey",
ADD COLUMN     "id" UUID NOT NULL DEFAULT gen_random_uuid(),
ADD COLUMN     "user_id" UUID,
ALTER COLUMN "mobile" DROP NOT NULL,
ADD CONSTRAINT "admins_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "staff" ADD COLUMN     "invite_token_hash" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "email" TEXT,
ADD COLUMN     "email_verified_at" TIMESTAMPTZ(3),
ADD COLUMN     "google_sub" TEXT,
ADD COLUMN     "name" TEXT,
ADD COLUMN     "password_hash" TEXT,
ALTER COLUMN "mobile" DROP NOT NULL;

-- CreateTable
CREATE TABLE "auth_attempts" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "email_hash" TEXT,
    "address_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "auth_attempts_email_hash_created_at_idx" ON "auth_attempts"("email_hash", "created_at");

-- CreateIndex
CREATE INDEX "auth_attempts_address_hash_kind_created_at_idx" ON "auth_attempts"("address_hash", "kind", "created_at");

-- CreateIndex
CREATE INDEX "auth_attempts_kind_created_at_idx" ON "auth_attempts"("kind", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "admins_mobile_key" ON "admins"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "admins_user_id_key" ON "admins"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invite_token_hash_key" ON "staff"("invite_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_sub_key" ON "users"("google_sub");

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Accounts with an email address (docs/decisions.md 254 to 265).

-- An account signs in with an email address, a mobile number, or both. The address is kept in
-- lowercase, so that one address is one account whatever its letters' case.
ALTER TABLE "users" ADD CONSTRAINT "users_sign_in_check" CHECK ("email" IS NOT NULL OR "mobile" IS NOT NULL);
ALTER TABLE "users" ADD CONSTRAINT "users_email_check" CHECK ("email" = lower("email") AND length("email") BETWEEN 3 AND 254);
ALTER TABLE "users" ADD CONSTRAINT "users_name_check" CHECK (length("name") BETWEEN 1 AND 80);

-- An admin is a number or an account: one of the two.
ALTER TABLE "admins" ADD CONSTRAINT "admins_who_check" CHECK (num_nonnulls("mobile", "user_id") = 1);

ALTER TABLE "auth_attempts" ADD CONSTRAINT "auth_attempts_kind_check" CHECK ("kind" IN ('password', 'sign_up'));

-- Invitations are links now (decision 257): a person's number no longer finds them. The ones
-- sent to a number are cancelled; the owner makes a link instead.
DROP POLICY staff_invitation ON "staff";
DROP FUNCTION app_current_mobile();
UPDATE "staff" SET "invited_at" = NULL WHERE "user_id" IS NULL AND "invited_at" IS NOT NULL;

-- The join page knows only its link's token: the team module sets app.invite_token_hash (the
-- token's SHA-256) in its own transaction and may then read that one row, to learn the shop and
-- the role (tenants_of_member then shows that shop). Everything after runs in the shop's own
-- context. Read-only, like link_by_token.
CREATE FUNCTION app_current_invite_token_hash() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT NULLIF(current_setting('app.invite_token_hash', true), '') $$;

CREATE POLICY staff_by_invite_token ON "staff" FOR SELECT
  USING (invite_token_hash = app_current_invite_token_hash() AND user_id IS NULL AND active);
