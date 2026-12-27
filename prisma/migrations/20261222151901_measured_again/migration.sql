-- AlterEnum
ALTER TYPE "order_event_kind" ADD VALUE 'measurements_changed';



-- ---------------------------------------------------------------------------
-- The stages waiting for someone who left the team, or who does another job now, go back to whoever
-- has that role (decision 355): until now nobody saw those pieces on their screen. A stage already
-- finished keeps who did it. The owner of the tables runs this for every shop.
ALTER TABLE "order_items" NO FORCE ROW LEVEL SECURITY;
ALTER TABLE "staff" NO FORCE ROW LEVEL SECURITY;
UPDATE "order_items" i SET "cutter_id" = NULL FROM "staff" s
 WHERE s."tenant_id" = i."tenant_id" AND s."id" = i."cutter_id" AND (NOT s."active" OR s."role" <> 'cutter') AND i."stage" IN ('new', 'cut');
UPDATE "order_items" i SET "tailor_id" = NULL FROM "staff" s
 WHERE s."tenant_id" = i."tenant_id" AND s."id" = i."tailor_id" AND (NOT s."active" OR s."role" <> 'tailor') AND i."stage" IN ('new', 'cut', 'sew');
UPDATE "order_items" i SET "embroiderer_id" = NULL FROM "staff" s
 WHERE s."tenant_id" = i."tenant_id" AND s."id" = i."embroiderer_id" AND (NOT s."active" OR s."role" <> 'embroiderer') AND i."stage" IN ('new', 'cut', 'sew', 'emb');
UPDATE "order_items" i SET "finisher_id" = NULL FROM "staff" s
 WHERE s."tenant_id" = i."tenant_id" AND s."id" = i."finisher_id" AND (NOT s."active" OR s."role" <> 'finisher') AND i."stage" IN ('new', 'cut', 'sew', 'emb', 'fin');
UPDATE "order_items" i SET "inspector_id" = NULL FROM "staff" s
 WHERE s."tenant_id" = i."tenant_id" AND s."id" = i."inspector_id" AND (NOT s."active" OR s."role" <> 'qc') AND i."stage" IN ('new', 'cut', 'sew', 'emb', 'fin', 'qc');
ALTER TABLE "staff" FORCE ROW LEVEL SECURITY;
ALTER TABLE "order_items" FORCE ROW LEVEL SECURITY;
