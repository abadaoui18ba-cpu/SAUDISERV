-- The quarter a payment of VAT to the authority is for (decision 463), such as "2026-2": paid late, once the next
-- quarter is over too, it is still that quarter's. Null for every other expense.
ALTER TABLE "books_expenses" ADD COLUMN "quarter" TEXT;
ALTER TABLE "books_expenses" ADD CONSTRAINT "books_expenses_quarter_check" CHECK ("quarter" IS NULL OR ("kind" = 'vat' AND "quarter" ~ '^20[0-9]{2}-[1-4]$'));
