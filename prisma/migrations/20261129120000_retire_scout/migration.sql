-- Retire the old model: Nspiire no longer searches the web for brands and
-- pitches them for a creator. It is a place brands bring campaigns to.
--
-- Drops the pre-deal Opportunity (Scout's scored leads and Pitch's drafted
-- emails), Contact (where Scout found people), and Brand.sponsorSignals (Scout's
-- evidence). Deal loses its link to an Opportunity; a deal is now born only from
-- a chosen CallApplication or an accepted BrandInterest.
--
-- On production the old rows are purged FIRST, by scripts/ensure-schema.cjs,
-- which keeps any old deal that has a Funding or Invoice record and lists it.
-- Idempotent, because that script applies these same statements and records
-- the migration, so `prisma migrate deploy` may meet a database that already
-- has them.
ALTER TABLE "Deal" DROP CONSTRAINT IF EXISTS "Deal_opportunityId_fkey";
DROP INDEX IF EXISTS "Deal_opportunityId_key";
ALTER TABLE "Deal" DROP COLUMN IF EXISTS "opportunityId";
DROP TABLE IF EXISTS "Opportunity";
DROP TYPE IF EXISTS "OpportunityStatus";
DROP TABLE IF EXISTS "Contact";
ALTER TABLE "Brand" DROP COLUMN IF EXISTS "sponsorSignals";
