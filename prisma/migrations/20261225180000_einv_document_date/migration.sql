-- A company's invoice that was held or refused is issued the day it is stamped again: its document has a date of
-- its own (decision 404). Empty: the invoice's date.
ALTER TABLE "einv_documents" ADD COLUMN     "issued_at" TIMESTAMPTZ(3);
