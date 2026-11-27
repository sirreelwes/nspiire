-- Money committed to one deal: funded by the brand before the creator makes
-- anything, released to the creator once the post is verified. Nspiire never
-- holds it -- between those two moments it is at Stripe, and the id columns
-- here are references to objects that live there.
--
-- Nothing is backfilled. Deals that predate this have no funding row, which
-- reads correctly as "no money has been committed through the platform".

-- CreateEnum
CREATE TYPE "FundingStatus" AS ENUM ('AWAITING', 'FUNDED', 'RELEASED', 'PART_RELEASED', 'RETURNED', 'VOID');

-- AlterTable
ALTER TABLE "Creator" ADD COLUMN     "payoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stripeAccountId" TEXT;

-- AlterTable
ALTER TABLE "BrandAccount" ADD COLUMN     "stripeCustomerId" TEXT;

-- CreateTable
CREATE TABLE "Funding" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "feeBps" INTEGER NOT NULL,
    "status" "FundingStatus" NOT NULL DEFAULT 'AWAITING',
    "releasedCents" INTEGER,
    "returnedCents" INTEGER,
    "paymentIntentId" TEXT,
    "transferId" TEXT,
    "refundId" TEXT,
    "offPlatform" BOOLEAN NOT NULL DEFAULT false,
    "fundedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Funding_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Funding_paymentIntentId_key" ON "Funding"("paymentIntentId");

-- CreateIndex
CREATE UNIQUE INDEX "Funding_transferId_key" ON "Funding"("transferId");

-- CreateIndex
CREATE UNIQUE INDEX "Funding_refundId_key" ON "Funding"("refundId");

-- CreateIndex
CREATE INDEX "Funding_dealId_status_idx" ON "Funding"("dealId", "status");

-- CreateIndex
CREATE INDEX "Funding_status_createdAt_idx" ON "Funding"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Creator_stripeAccountId_key" ON "Creator"("stripeAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "BrandAccount_stripeCustomerId_key" ON "BrandAccount"("stripeCustomerId");

-- AddForeignKey
ALTER TABLE "Funding" ADD CONSTRAINT "Funding_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

