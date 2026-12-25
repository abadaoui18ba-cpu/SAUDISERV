-- When each roll was last measured (decision 427): what was cut before that is in what was found, so a cut
-- that is told afterwards takes nothing more off it. No shop has a stock yet: there is nothing to fill in.
ALTER TABLE "stock_rolls" ADD COLUMN "counted_at" TIMESTAMPTZ(3);

-- When the cloth of a movement was cut, for one that was written later than the cut.
ALTER TABLE "stock_moves"
  ADD COLUMN "cut_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "stock_moves_cut_at_check" CHECK ("cut_at" IS NULL OR "kind" IN ('cut', 'back'));

-- When nobody had to say any more from which roll a piece was cut (decision 428).
ALTER TABLE "stock_items" ADD COLUMN "settled_at" TIMESTAMPTZ(3);
