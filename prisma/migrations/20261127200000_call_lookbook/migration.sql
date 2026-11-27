-- The lookbook link on a call: where the clothes are.
--
-- Additive and nullable, so it is safe in both directions — the deployed code
-- that predates it simply never selects the column, and every existing call
-- reads as "no lookbook", which is exactly what those calls are. No backfill:
-- a link nobody typed is a link this app invented.
ALTER TABLE "Call" ADD COLUMN "lookbookUrl" TEXT;
