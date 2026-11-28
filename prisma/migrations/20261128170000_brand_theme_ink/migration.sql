-- Which ink a brand's wash carries. Nullable, and null means white, which is
-- what every existing wash uses.
ALTER TABLE "Brand" ADD COLUMN "themeInk" TEXT;
