-- A campaign has a budget, and choosing a creator spends some of it.
--
-- Both columns hold cents and both are nullable, because both are the brand's
-- own typed numbers and "they didn't say" has to stay sayable: a call with no
-- budget is a call where the money is still a conversation, and a creator
-- chosen with no figure on them is a yes without a price agreed yet.
--
-- Nothing is backfilled. Every existing call was written before a budget
-- existed, so a number here would be one this app invented about somebody
-- else's money.
ALTER TABLE "Call" ADD COLUMN "budgetCents" INTEGER;
ALTER TABLE "CallApplication" ADD COLUMN "offerCents" INTEGER;
