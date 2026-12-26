-- What a supplier's invoice was for, when no delivery and no order says it: cloth to be cut, or products to be sold (decision 504).
ALTER TABLE "buy_bills" ADD COLUMN "bought" TEXT;
ALTER TABLE "buy_bills" ADD CONSTRAINT "buy_bills_bought_check" CHECK ("bought" IN ('cloth', 'goods'));
