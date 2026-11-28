-- A brand's own wordmark, for their own console.
--
-- Text rather than bytes: what is stored is an SVG rebuilt from geometry
-- (see src/lib/brands/logo.ts), a few kB of path data, which needs no blob
-- store and recolours with the surface.
ALTER TABLE "Brand" ADD COLUMN "logoSvg" TEXT;
ALTER TABLE "Brand" ADD COLUMN "logoAspect" DOUBLE PRECISION;
ALTER TABLE "Brand" ADD COLUMN "logoFetchedAt" TIMESTAMP(3);
