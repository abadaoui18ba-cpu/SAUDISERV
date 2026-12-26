-- What a gift of the loyalty card used up (decision 477): the card's size when it was given, so that a
-- card made longer or shorter since neither takes back what a customer earned nor gives it twice.
ALTER TABLE "reach_uses" ADD COLUMN "every" INTEGER;
