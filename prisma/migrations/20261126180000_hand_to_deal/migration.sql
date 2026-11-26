-- Link a mutual yes to the deal it became.
--
-- Both two-sided surfaces ended in a status and nothing else: a chosen hand on
-- a call, an accepted interest from the roster. Both tell the brand that Iris
-- will come back with terms, and nothing carried that out. These columns are
-- what lets the dashboard queue tell an owed hand-off from a done one.

-- AlterTable
ALTER TABLE "BrandInterest" ADD COLUMN     "dealId" TEXT;

-- AlterTable
ALTER TABLE "CallApplication" ADD COLUMN     "dealId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "BrandInterest_dealId_key" ON "BrandInterest"("dealId");

-- CreateIndex
CREATE UNIQUE INDEX "CallApplication_dealId_key" ON "CallApplication"("dealId");

-- AddForeignKey
ALTER TABLE "BrandInterest" ADD CONSTRAINT "BrandInterest_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CallApplication" ADD CONSTRAINT "CallApplication_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
