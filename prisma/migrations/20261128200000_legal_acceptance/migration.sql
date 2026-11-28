-- Acceptance records: who was shown which legal document, which version, when.
--
-- Entirely additive. One new table and one new enum; no existing table is
-- altered and no column changes type, so code that predates this never selects
-- anything new and a deploy that runs ahead of the code is inert.
--
-- The nullable creatorId/brandAccountId pair is deliberate: exactly one is set
-- per row, enforced in application code (recordAcceptance) rather than by a
-- CHECK constraint, so that a third kind of signer later is a code change
-- rather than a migration against a table holding consent records.

CREATE TYPE "LegalDocument" AS ENUM (
  'CREATOR_TERMS',
  'BRAND_TERMS',
  'PRIVACY_POLICY',
  'PAYMENT_AGENCY',
  'MEMBERSHIP_AUTORENEWAL'
);

CREATE TABLE "LegalAcceptance" (
    "id" TEXT NOT NULL,
    "document" "LegalDocument" NOT NULL,
    "version" TEXT NOT NULL,
    "textHash" TEXT NOT NULL,
    "creatorId" TEXT,
    "brandAccountId" TEXT,
    "gate" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegalAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LegalAcceptance_creatorId_document_idx" ON "LegalAcceptance"("creatorId", "document");
CREATE INDEX "LegalAcceptance_brandAccountId_document_idx" ON "LegalAcceptance"("brandAccountId", "document");
CREATE INDEX "LegalAcceptance_document_version_idx" ON "LegalAcceptance"("document", "version");

-- ON DELETE SET NULL, not CASCADE. A creator asking for deletion does not get
-- to take the consent record with them: it is evidence of an agreement that
-- governed money that moved, and tax and dispute obligations outlive the
-- account. The row survives with its subject detached.
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "Creator"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_brandAccountId_fkey"
    FOREIGN KEY ("brandAccountId") REFERENCES "BrandAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
