-- What goes back to who sold it, or was typed by mistake, says which movement brought it: what it cost goes with it (decision 506).
ALTER TABLE "retail_moves" ADD COLUMN "came_id" UUID;
CREATE INDEX "retail_moves_tenant_id_came_id_idx" ON "retail_moves"("tenant_id", "came_id");
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_tenant_id_came_id_fkey" FOREIGN KEY ("tenant_id", "came_id") REFERENCES "retail_moves"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "retail_moves" ADD CONSTRAINT "retail_moves_came_check" CHECK ("came_id" IS NULL OR ("kind" = 'off' AND "reason" IN ('returned', 'mistake')));
