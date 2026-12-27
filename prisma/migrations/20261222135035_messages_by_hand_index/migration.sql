-- CreateIndex
CREATE INDEX "outbound_messages_tenant_id_by_hand_updated_at_idx" ON "outbound_messages"("tenant_id", "by_hand", "updated_at");
