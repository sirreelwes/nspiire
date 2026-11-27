-- The band a brand will pay for one post, in cents.
--
-- Both nullable with no default and no backfill: the free-text payRange that
-- came before this cannot be parsed into numbers safely ("$400-800 a video"
-- and "$400-800 for the campaign" read the same to a machine), so every
-- existing call keeps a null band. A null band is shown to every creator, so
-- nothing already published disappears from a feed when this lands.
-- AlterTable
ALTER TABLE "Call" ADD COLUMN     "payMaxCents" INTEGER,
ADD COLUMN     "payMinCents" INTEGER;
