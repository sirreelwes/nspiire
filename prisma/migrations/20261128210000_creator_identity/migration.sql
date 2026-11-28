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

-- IF NOT EXISTS on every line, and the backfill guarded below, so this file
-- can be run twice without failing.
--
-- Not belt-and-braces. The deploy path for this database applies schema by
-- hand ahead of the push, which leaves _prisma_migrations with no row for a
-- migration whose columns are already there — and the next `migrate deploy`
-- then tries to apply it afresh. scripts/ensure-schema.cjs was written
-- because that exact sequence failed half-applied and blocked every deploy
-- after it. A migration that survives being run again is the cheap way out.
ALTER TABLE "SocialAccount" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "SocialAccount" ADD COLUMN IF NOT EXISTS "verifiedHandle" TEXT;

ALTER TABLE "Creator" ADD COLUMN IF NOT EXISTS "identityVouchedAt" TIMESTAMP(3);
ALTER TABLE "Creator" ADD COLUMN IF NOT EXISTS "identityVouchedBy" TEXT;
ALTER TABLE "Creator" ADD COLUMN IF NOT EXISTS "identityVouchedNote" TEXT;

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
-- The note is the guard, not the timestamp. withdrawCreatorVouch() clears
-- identityVouchedAt and identityVouchedBy but deliberately KEEPS the note, so
-- a creator whose vouch was withdrawn still has one — and testing the note is
-- what stops a second run of this file quietly handing back a vouch somebody
-- took away on purpose.
UPDATE "Creator"
SET "identityVouchedAt" = NOW(),
    "identityVouchedBy" = 'migration:20261128210000',
    "identityVouchedNote" = 'Onboarded by hand, before platform proof existed.'
WHERE "appliedAt" IS NULL
  AND "identityVouchedNote" IS NULL;
