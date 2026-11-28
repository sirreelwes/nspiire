-- Platform-specific calls: a price per platform, and a hand that says which.
--
-- Both additive and safe in both directions. Code that predates them never
-- selects either column; code that follows reads the defaults as the right
-- answer for every row already there.
--
-- Call.payByPlatform defaults to '{}', which parsePayByPlatform() reads as
-- "this call prices nothing per platform" — so every existing call keeps
-- paying its call-wide band (payMinCents/payMaxCents) exactly as it does
-- today. There is no backfill: splitting one band into per-platform rates
-- would be this app inventing prices a brand never typed.
ALTER TABLE "Call" ADD COLUMN "payByPlatform" JSONB NOT NULL DEFAULT '{}';

-- An empty array is the honest reading of every hand raised before this
-- existed: nobody was asked which platform, so nothing claims they said. The
-- surfaces fall back to the call-wide band for those, which is the figure
-- those hands were raised against.
--
-- Written the way Prisma writes a list column — a default and no NOT NULL,
-- exactly as SocialAccount.scopes was added in
-- 20260831205416_social_account_oauth_and_metrics. Declaring NOT NULL here
-- instead would read as drift the next time anybody diffs the schema.
ALTER TABLE "CallApplication"
  ADD COLUMN "platforms" "Platform"[] DEFAULT ARRAY[]::"Platform"[];
