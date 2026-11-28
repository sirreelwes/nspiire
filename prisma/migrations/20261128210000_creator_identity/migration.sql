-- Proving a handle, and vouching for a person.
--
-- A SocialAccount.handle has always been a claim: typed into /creator/apply by
-- whoever was filling the form, about whatever account they named. Nothing
-- compared it to the platform, so "I am @someone" and "I hold @someone" were
-- the same row. These columns separate them.
--
-- Entirely additive: five nullable columns across two tables, no type changes,
-- no new constraints and no drops. Code that predates this never selects them,
-- so a deploy that runs ahead of the code is inert — and code that runs ahead
-- of the deploy is the only failure mode, which is why this goes first.

ALTER TABLE "SocialAccount" ADD COLUMN "verifiedAt" TIMESTAMP(3);
ALTER TABLE "SocialAccount" ADD COLUMN "verifiedHandle" TEXT;

ALTER TABLE "Creator" ADD COLUMN "identityVouchedAt" TIMESTAMP(3);
ALTER TABLE "Creator" ADD COLUMN "identityVouchedBy" TEXT;
ALTER TABLE "Creator" ADD COLUMN "identityVouchedNote" TEXT;

-- NOTHING is backfilled onto SocialAccount.
--
-- The temptation is to mark every account that already has an access token as
-- proven — they did authorize, after all. But the handle on those rows was
-- never compared to the @username behind the token, which is the entire fact
-- this column exists to carry, and a backfill would assert it for exactly the
-- rows nobody has checked. They become proven on their next sync instead,
-- where the proof is actually obtained. See syncAccount().

-- Creators are vouched, on the same reasoning the membership column used when
-- it was added: a creator an operator typed in was identified by hand, and
-- that IS the vouch. The signal for "typed in rather than applied" is the one
-- that column already relies on — appliedAt IS NULL, because nobody applied.
--
-- Creators who applied for themselves get nothing. They are precisely the rows
-- this feature exists to doubt, and clearing them here would ship the hole it
-- was written to close. There are few enough of them to go through by hand,
-- which is the work this migration is deliberately not doing for whoever reads
-- the console next.
UPDATE "Creator"
SET "identityVouchedAt" = NOW(),
    "identityVouchedBy" = 'migration:20261128210000',
    "identityVouchedNote" = 'Onboarded by hand, before platform proof existed.'
WHERE "appliedAt" IS NULL;
