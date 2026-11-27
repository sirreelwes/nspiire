-- A creator can apply for themselves, so a Creator row stops meaning "approved".
--
-- Until now the only way a Creator existed was an operator typing one in, and
-- that act was the vetting. /creator/apply lets a creator put themselves
-- forward instead, which means the row and the decision are two different
-- things and the decision needs somewhere to live. Same enum and same columns
-- as BrandAccount: one vocabulary for membership, not two.
--
-- The backfill is the important line. Every creator in this table predates the
-- column and was onboarded by hand, so they are ACTIVE — leaving them on the
-- PENDING default would bounce the entire live roster to the waiting page on
-- the next deploy.

-- AlterTable
ALTER TABLE "Creator" ADD COLUMN     "membership" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "appliedAt" TIMESTAMP(3),
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedBy" TEXT,
ADD COLUMN     "decisionNote" TEXT;

-- Everyone who was here before the column was vetted by hand.
UPDATE "Creator" SET "membership" = 'ACTIVE';

-- CreateIndex
CREATE INDEX "Creator_membership_idx" ON "Creator"("membership");
