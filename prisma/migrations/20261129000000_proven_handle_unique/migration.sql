-- A handle belongs to whoever can prove it, not to whoever typed it first.
--
-- @@unique([platform, handle]) made the first claim final. Someone who
-- registered with a well-known creator's handle held that string for good, and
-- the creator themselves was turned away from /creator/apply with "that
-- account is already on Nspiire" — about their own account. The constraint
-- meant to stop two people sharing an account was instead the thing that let
-- one person take it.
--
-- Uniqueness now applies to PROVEN accounts only: an unlimited number of
-- people may claim @bigname, and the one whose OAuth round trip comes back
-- naming @bigname is the one who gets it. See lib/tiktok/identity.ts.
--
-- Indexed on lower("handle") rather than "handle", and the predicate compares
-- case-insensitively too, because "@Wine.Blind" and "wine.blind" are one
-- account everywhere else in this codebase (normalizeHandle) and a unique
-- index that disagreed would be a way around it.

DROP INDEX IF EXISTS "SocialAccount_platform_handle_key";

CREATE UNIQUE INDEX IF NOT EXISTS "SocialAccount_platform_proven_handle_key"
  ON "SocialAccount" ("platform", lower("handle"))
  WHERE "verifiedAt" IS NOT NULL
    AND lower("verifiedHandle") = lower("handle");

-- The ordinary lookup index the dropped constraint used to provide for free.
-- Without it, "who else claims this handle" is a sequential scan.
CREATE INDEX IF NOT EXISTS "SocialAccount_platform_handle_idx"
  ON "SocialAccount" ("platform", "handle");
