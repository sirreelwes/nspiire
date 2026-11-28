-- How close one call is to what one creator actually makes.
--
-- A new table and nothing else: no columns added to anything that exists, no
-- type changes, no drops. Deployed code that predates this never reads it, and
-- code that follows reads an empty table as "nothing judged yet" and falls
-- back to the word match the feed has always used — so this is safe to apply
-- in either order, which is the point.
--
-- IF NOT EXISTS throughout, like 20261128210000_creator_identity, because the
-- deploy path for this database applies schema by hand ahead of the push and
-- `migrate deploy` then comes along behind it. A migration that survives being
-- run twice is the cheap way out.
CREATE TABLE IF NOT EXISTS "CallFit" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "rationale" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallFit_pkey" PRIMARY KEY ("id")
);

-- One row per pair, which is what makes the upsert in refreshFits() idempotent:
-- two feed loads racing each other write the same row rather than two.
CREATE UNIQUE INDEX IF NOT EXISTS "CallFit_callId_creatorId_key" ON "CallFit"("callId", "creatorId");

-- Every read is "this creator's fits", one query per feed load.
CREATE INDEX IF NOT EXISTS "CallFit_creatorId_idx" ON "CallFit"("creatorId");

-- Foreign keys in a guarded block: ADD CONSTRAINT has no IF NOT EXISTS, and a
-- second run must not fail on one that is already there.
--
-- ON DELETE CASCADE on both, which no other table here uses: a fit is derived
-- data about a pair of rows and is worth nothing once either is gone. It also
-- keeps scripts/purge-brand-accounts.cjs working, which deletes a brand's
-- calls and would otherwise be refused by a score nobody knew was there.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CallFit_callId_fkey') THEN
        ALTER TABLE "CallFit" ADD CONSTRAINT "CallFit_callId_fkey"
            FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CallFit_creatorId_fkey') THEN
        ALTER TABLE "CallFit" ADD CONSTRAINT "CallFit_creatorId_fkey"
            FOREIGN KEY ("creatorId") REFERENCES "Creator"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Nothing is backfilled. There is nothing to backfill it FROM: the word match
-- this replaces is not a score, and writing one in would assert a judgement
-- no model made.
