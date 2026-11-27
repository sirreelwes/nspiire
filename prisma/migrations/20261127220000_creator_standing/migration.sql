-- The audience line: what a call asks for, and who is paying to be here.
--
-- Both additive, and safe in both directions. Deployed code that predates
-- them never selects either column; code that follows reads the defaults as
-- the right answer for every existing row.
--
-- Call.requirements defaults to '{}', which effectiveRequirements() reads as
-- the HOUSE line (5,000 TikTok / 1,000 Instagram) rather than as "anyone".
-- That is deliberate and it is the whole reason there is no backfill: writing
-- the current numbers into every old row would freeze them at today's values,
-- and a brand who never typed a requirement has not asked for one.
ALTER TABLE "Call" ADD COLUMN "requirements" JSONB NOT NULL DEFAULT '{}';

-- Null means "has never paid", which is every creator today. Nobody is locked
-- out by it: standingOf() puts an under-the-line creator in GRACE while
-- BILLING_OPEN is false, and there is no checkout to write this column yet.
ALTER TABLE "Creator" ADD COLUMN "membershipPaidUntil" TIMESTAMP(3);
