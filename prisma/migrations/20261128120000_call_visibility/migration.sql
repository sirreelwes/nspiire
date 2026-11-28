-- Who a brand lets see its call.
--
-- PUBLIC is the default and what every existing call becomes: until now every
-- member read every open call, and that stays the behaviour for anything a
-- brand has not deliberately limited. QUALIFIED calls are shown only to
-- creators who meet that call's audience requirement, and never on the public
-- /campaigns feed.
--
-- Additive, and idempotent: scripts/ensure-schema.cjs applies these same
-- statements during the production build, so `prisma migrate deploy` may meet
-- a database that already has them.
DO $$ BEGIN
  CREATE TYPE "CallVisibility" AS ENUM ('PUBLIC', 'QUALIFIED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE "Call" ADD COLUMN IF NOT EXISTS "visibility" "CallVisibility" NOT NULL DEFAULT 'PUBLIC';
