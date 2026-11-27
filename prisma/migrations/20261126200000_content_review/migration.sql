-- Content review: the cut the creator made, and the brand's answer to it.
--
-- The loop a call implied and nothing carried out. A brand chose a hand, Iris
-- made the deal, and then there was nowhere for the work itself to go: no
-- object for a video, no way for a brand to say "shorter" or "yes", and no
-- record of where an approved cut went live.
--
-- Rows are append-only once reviewed. A brand accepts one specific cut, and
-- an edit to that row's url afterwards would carry the acceptance to content
-- nobody approved, which is the failure termsApprovedFingerprint already
-- guards against on the money. version is unique per deal so a revision has
-- to be a new row.

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'CHANGES_REQUESTED');

-- CreateTable
CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "note" TEXT,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "postedUrl" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Submission_dealId_version_key" ON "Submission"("dealId", "version");

-- CreateIndex
CREATE INDEX "Submission_dealId_status_idx" ON "Submission"("dealId", "status");

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
