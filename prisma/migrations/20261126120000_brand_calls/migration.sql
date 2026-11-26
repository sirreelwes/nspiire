-- Open calls: a brand says what it is looking for, creators raise a hand.
--
-- The roster runs brand -> creator, one ask at a time, and needs a roster to
-- be worth browsing. A call runs the other way and works at any roster size:
-- posted once, answered by whoever wants it.
--
-- Calls land PENDING. A call is a broadcast to every creator on the platform,
-- so an unvetted company's first post waits for review; an approved member's
-- is published straight away by the action that writes it.
CREATE TYPE "CallStatus" AS ENUM ('PENDING', 'OPEN', 'CLOSED', 'DECLINED');
CREATE TYPE "ApplicationStatus" AS ENUM ('RAISED', 'CHOSEN', 'PASSED', 'WITHDRAWN');

CREATE TABLE "Call" (
  "id"             TEXT NOT NULL,
  "brandAccountId" TEXT NOT NULL,
  "briefId"        TEXT,
  "title"          TEXT NOT NULL,
  "looking"        TEXT NOT NULL,
  "format"         TEXT,
  "deliverables"   TEXT,
  "payRange"       TEXT,
  "postingWindow"  TEXT,
  "spots"          INTEGER,
  "vibe"           TEXT,
  "status"         "CallStatus" NOT NULL DEFAULT 'PENDING',
  "closesAt"       TIMESTAMP(3),
  "reviewNote"     TEXT,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Call_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Call_status_createdAt_idx" ON "Call"("status", "createdAt");
CREATE INDEX "Call_brandAccountId_idx" ON "Call"("brandAccountId");
ALTER TABLE "Call"
  ADD CONSTRAINT "Call_brandAccountId_fkey"
  FOREIGN KEY ("brandAccountId") REFERENCES "BrandAccount"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Call"
  ADD CONSTRAINT "Call_briefId_fkey"
  FOREIGN KEY ("briefId") REFERENCES "SoundBrief"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- One hand per creator per call: the unique constraint is what makes raising a
-- hand idempotent, so a double tap edits the note instead of queueing twice.
CREATE TABLE "CallApplication" (
  "id"        TEXT NOT NULL,
  "callId"    TEXT NOT NULL,
  "creatorId" TEXT NOT NULL,
  "note"      TEXT,
  "status"    "ApplicationStatus" NOT NULL DEFAULT 'RAISED',
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CallApplication_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CallApplication_callId_creatorId_key" ON "CallApplication"("callId", "creatorId");
CREATE INDEX "CallApplication_creatorId_status_idx" ON "CallApplication"("creatorId", "status");
CREATE INDEX "CallApplication_callId_status_idx" ON "CallApplication"("callId", "status");
ALTER TABLE "CallApplication"
  ADD CONSTRAINT "CallApplication_callId_fkey"
  FOREIGN KEY ("callId") REFERENCES "Call"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CallApplication"
  ADD CONSTRAINT "CallApplication_creatorId_fkey"
  FOREIGN KEY ("creatorId") REFERENCES "Creator"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
