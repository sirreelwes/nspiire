-- Who a brand lets see its call.
--
-- PUBLIC is the default and what every existing call becomes: until now every
-- member read every open call, and that stays the behaviour for anything a
-- brand has not deliberately limited. QUALIFIED calls are shown only to
-- creators who meet that call's audience requirement, and never on the public
-- /campaigns feed.
--
-- Additive: deployed code that predates it never selects the column.
CREATE TYPE "CallVisibility" AS ENUM ('PUBLIC', 'QUALIFIED');
ALTER TABLE "Call" ADD COLUMN "visibility" "CallVisibility" NOT NULL DEFAULT 'PUBLIC';
