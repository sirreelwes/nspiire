-- The brand's own colour, as a call-poster wash. All nullable: a brand with
-- no stored colour keeps the generated wash, which is the existing behaviour.
ALTER TABLE "Brand" ADD COLUMN "themeFrom" TEXT;
ALTER TABLE "Brand" ADD COLUMN "themeTo" TEXT;
ALTER TABLE "Brand" ADD COLUMN "themeWash" TEXT;
ALTER TABLE "Brand" ADD COLUMN "themeSource" TEXT;
ALTER TABLE "Brand" ADD COLUMN "themeFetchedAt" TIMESTAMP(3);
