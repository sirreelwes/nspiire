-- The platform fee becomes two-sided: 5% off the creator's payout and 5% added
-- to the brand's bill, instead of 10% off the creator alone.
--
-- Hand-written rather than generated. `prisma migrate diff` renders a rename as
-- DROP COLUMN + ADD COLUMN, which is correct for an empty table and destroys
-- the rate snapshot on a populated one. RENAME keeps it either way, and a
-- migration is replayed on databases nobody is looking at.

-- The existing fee was always the creator's side, so this is a rename and not
-- a new meaning.
ALTER TABLE "Funding" RENAME COLUMN "feeBps" TO "creatorFeeBps";

-- Added in two steps so the column lands NOT NULL on a table that may have
-- rows, and ends with no default so a writer that forgets it fails loudly
-- rather than silently charging a brand nothing.
--
-- The transitional default is 0, not 500: any funding opened before this
-- migration charged the brand nothing, and backfilling 500 would claim a fee
-- that was never taken.
ALTER TABLE "Funding" ADD COLUMN "brandFeeBps" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Funding" ALTER COLUMN "brandFeeBps" DROP DEFAULT;
