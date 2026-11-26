-- A ceiling on brand sign-ups, counted in Postgres.
--
-- Every BrandAccount row in production arrived from a bot: pronounceable fake
-- company names on free mail, and one company name that was a tracking URL.
-- Registration has to stay public — the gate on this product is membership,
-- not registration — so the defences go on the form instead, and the one that
-- needs a store is the per-address ceiling.
--
-- A table rather than a counter in memory. On Vercel an in-memory counter is
-- per lambda instance, so the real limit becomes three times however many
-- instances the traffic spins up; the operator gate says as much about its own
-- login. This is one indexed count on a connection that is already open.
--
-- The address is an HMAC, never the address. The ceiling needs to recognise a
-- repeat visitor, not to know who it is, and storing the raw IP would make this
-- a log of everyone who ever opened the sign-up page.
--
-- No foreign key to BrandAccount on purpose: most of these rows are attempts
-- that never became an account, and the ones that did must not drag an audit
-- row along when an account is deleted.
CREATE TABLE "SignupAttempt" (
  "id"        TEXT NOT NULL,
  "ipHash"    TEXT NOT NULL,
  "outcome"   TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SignupAttempt_pkey" PRIMARY KEY ("id")
);

-- The counting index: one address, one hour.
CREATE INDEX "SignupAttempt_ipHash_createdAt_idx" ON "SignupAttempt"("ipHash", "createdAt");
-- The pruning index. Rows are kept a week — the hour is the limit, the week is
-- the evidence that says whether this is still happening.
CREATE INDEX "SignupAttempt_createdAt_idx" ON "SignupAttempt"("createdAt");
