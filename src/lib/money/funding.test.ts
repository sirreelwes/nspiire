import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_FEE_BPS,
  MAX_FEE_BPS,
  businessDaysBetween,
  canSettle,
  clearToWork,
  describeFee,
  feeBpsFromEnv,
  fundingLine,
  killFeeEarned,
  killSplit,
  openFunding,
  payoutLine,
  releaseVerdict,
  reviewOverdue,
  roundsLeft,
  roundsUsed,
  splitFor,
} from "./funding.ts";
import type { FundingStatus } from "./funding.ts";

/**
 * The money, as rules — checked.
 *
 * `node --test` and `node:assert`, no framework: these modules are pure
 * integers, dates and comparisons, so there is nothing to mock and nothing a
 * test runner would add except a dependency. Node strips the types and runs
 * the real source, which means there is no build step standing between the
 * code that moves money and the code that checks it.
 *
 * What is NOT here: anything that touches Stripe, Prisma or the network. Those
 * paths are exercised by hand against Stripe test mode — see
 * stripe-runbook.md. This file is the part that can be proved.
 */

/* ------------------------------------------------------------------ helpers */

/** November 2026. The 2nd is a Monday, which several tests below lean on. */
const nov = (day: number) => new Date(2026, 10, day);
const MON = nov(2);
const FRI = nov(6);

const sub = (
  status: "PENDING" | "ACCEPTED" | "CHANGES_REQUESTED",
  day: number,
) => ({ status, createdAt: nov(day) });

/* ------------------------------------------------- splitFor: the arithmetic */

test("splitFor: the fee comes off and the net is the remainder", () => {
  assert.deepEqual(splitFor(100_000, 1500), {
    grossCents: 100_000,
    feeCents: 15_000,
    netCents: 85_000,
  });
  assert.deepEqual(splitFor(33_333, 1500), {
    grossCents: 33_333,
    feeCents: 5_000,
    netCents: 28_333,
  });
  assert.deepEqual(splitFor(33, 1500), {
    grossCents: 33,
    feeCents: 5,
    netCents: 28,
  });
});

test("splitFor: no fee leaves the whole amount with the creator", () => {
  assert.deepEqual(splitFor(50_000, 0), {
    grossCents: 50_000,
    feeCents: 0,
    netCents: 50_000,
  });
});

test("splitFor: an absurd rate is clamped, never applied", () => {
  // A misconfigured env var must not be able to take 99.99% of a creator's fee.
  assert.deepEqual(splitFor(10_000, 9999), {
    grossCents: 10_000,
    feeCents: 5_000,
    netCents: 5_000,
  });
});

test("splitFor: nonsense amounts floor at zero rather than going negative", () => {
  assert.deepEqual(splitFor(0, 1500), {
    grossCents: 0,
    feeCents: 0,
    netCents: 0,
  });
  assert.deepEqual(splitFor(-500, 1500), {
    grossCents: 0,
    feeCents: 0,
    netCents: 0,
  });
});

test("splitFor: no cent is invented or lost, at any amount or any rate", () => {
  // The reason the net is the remainder rather than its own rounding. A ledger
  // a penny off is a ledger nobody can reconcile, and neither side can be told
  // which of them owns the penny.
  for (const bps of [0, 1, 750, 1500, 2500, 3333, MAX_FEE_BPS]) {
    for (let cents = 1; cents <= 20_000; cents++) {
      const s = splitFor(cents, bps);
      assert.equal(
        s.feeCents + s.netCents,
        cents,
        `${cents}c at ${bps}bps split into ${s.feeCents} + ${s.netCents}`,
      );
    }
  }
});

/* -------------------------------------------------------- killSplit: no fee */

test("killSplit: the creator's share is whole and Nspiire takes nothing", () => {
  // There is no completed placement to earn a commission on, and skimming a
  // consolation payment would be indefensible.
  assert.deepEqual(killSplit(100_000), { creatorCents: 30_000, brandCents: 70_000 });
  assert.deepEqual(killSplit(33_333), { creatorCents: 10_000, brandCents: 23_333 });
  assert.deepEqual(killSplit(100_000, 10_000), {
    creatorCents: 100_000,
    brandCents: 0,
  });
  assert.deepEqual(killSplit(100_000, 0), { creatorCents: 0, brandCents: 100_000 });
});

test("killSplit: also adds up exactly", () => {
  for (let cents = 1; cents <= 20_000; cents++) {
    const s = killSplit(cents);
    assert.equal(s.creatorCents + s.brandCents, cents);
  }
});

/* ------------------------------------------------------------ the fee dial */

test("feeBpsFromEnv: a blank var falls back instead of meaning zero", () => {
  // This is the bug this test exists for. Number("") is 0, and this repo's own
  // .env.local declares every NSPIIRE_* var as an empty string — so reading the
  // var straight would set the platform fee to 0% on every machine where it is
  // present but unfilled.
  assert.equal(feeBpsFromEnv(""), DEFAULT_FEE_BPS);
  assert.equal(feeBpsFromEnv("   "), DEFAULT_FEE_BPS);
  assert.equal(feeBpsFromEnv(undefined), DEFAULT_FEE_BPS);
});

test("feeBpsFromEnv: an explicit zero IS honoured", () => {
  // Waiving the fee is a real decision and must be expressible.
  assert.equal(feeBpsFromEnv("0"), 0);
});

test("feeBpsFromEnv: unparseable values fall back rather than guessing", () => {
  assert.equal(feeBpsFromEnv("fifteen"), DEFAULT_FEE_BPS);
  assert.equal(feeBpsFromEnv("-500"), DEFAULT_FEE_BPS);
  assert.equal(feeBpsFromEnv("1500.5"), DEFAULT_FEE_BPS);
});

test("feeBpsFromEnv: a sane value is used and an absurd one is clamped", () => {
  assert.equal(feeBpsFromEnv("1000"), 1000);
  assert.equal(feeBpsFromEnv("90000"), MAX_FEE_BPS);
});

test("describeFee: says the rate the way a person would", () => {
  assert.equal(describeFee(1500), "15%");
  assert.equal(describeFee(1250), "12.5%");
});

/* --------------------------------------------- canSettle: money cannot un-move */

test("canSettle: a funding cannot skip being funded", () => {
  assert.equal(canSettle("AWAITING", "FUNDED"), true);
  assert.equal(canSettle("AWAITING", "VOID"), true);
  assert.equal(canSettle("AWAITING", "RELEASED"), false);
});

test("canSettle: funded money can be released, split or returned, not voided", () => {
  assert.equal(canSettle("FUNDED", "RELEASED"), true);
  assert.equal(canSettle("FUNDED", "PART_RELEASED"), true);
  assert.equal(canSettle("FUNDED", "RETURNED"), true);
  // VOID means "nothing ever happened", which is a lie once money has landed.
  assert.equal(canSettle("FUNDED", "VOID"), false);
});

test("canSettle: every settled state is terminal", () => {
  // A correction is a new funding plus a note, never an edit, so the row an
  // accountant reads is the row of what happened.
  for (const settled of ["RELEASED", "PART_RELEASED", "RETURNED"] as FundingStatus[]) {
    for (const to of [
      "AWAITING",
      "FUNDED",
      "RELEASED",
      "PART_RELEASED",
      "RETURNED",
      "VOID",
    ] as FundingStatus[]) {
      assert.equal(canSettle(settled, to), false, `${settled} -> ${to}`);
    }
  }
});

/* ------------------------------------------------------- the fairness gate */

test("clearToWork: only money actually held clears a creator to work", () => {
  // The whole design rests on this. AWAITING is a brand that was asked and has
  // not paid, which is the common case, not the rare one.
  assert.equal(clearToWork({ status: "FUNDED" }), true);
  assert.equal(clearToWork({ status: "AWAITING" }), false);
  assert.equal(clearToWork({ status: "RELEASED" }), false);
  assert.equal(clearToWork({ status: "RETURNED" }), false);
  assert.equal(clearToWork({ status: "VOID" }), false);
  assert.equal(clearToWork(null), false);
});

/* --------------------------------------------------------- openFunding */

test("openFunding: the newest live funding, ignoring dead ones", () => {
  const returned = { status: "RETURNED" as FundingStatus, createdAt: nov(9) };
  const funded = { status: "FUNDED" as FundingStatus, createdAt: nov(2) };
  const awaiting = { status: "AWAITING" as FundingStatus, createdAt: nov(5) };

  assert.equal(openFunding([]), null);
  assert.equal(openFunding([returned]), null);
  // A later dead funding does not hide an earlier live one.
  assert.equal(openFunding([returned, funded]), funded);
  assert.equal(openFunding([funded, awaiting]), awaiting);
});

/* ---------------------------------------------- the review clock */

test("businessDaysBetween: weekends do not run the clock", () => {
  assert.equal(businessDaysBetween(MON, MON), 0);
  assert.equal(businessDaysBetween(MON, FRI), 4);
  // Saturday adds nothing to Friday's count.
  assert.equal(businessDaysBetween(MON, nov(7)), 4);
  assert.equal(businessDaysBetween(MON, nov(9)), 5);
  assert.equal(businessDaysBetween(FRI, nov(9)), 1);
});

test("businessDaysBetween: backwards is zero, not negative", () => {
  assert.equal(businessDaysBetween(nov(9), MON), 0);
});

test("reviewOverdue: five working days, so a Friday cut is not late on Monday", () => {
  assert.equal(reviewOverdue(MON, FRI), false);
  assert.equal(reviewOverdue(MON, nov(9)), true);
  // The case that would otherwise punish a brand for the weekend.
  assert.equal(reviewOverdue(FRI, nov(8)), false);
});

/* ------------------------------------------------- rounds and the kill fee */

test("roundsUsed / roundsLeft: only a sent-back cut spends a round", () => {
  assert.equal(roundsUsed([sub("PENDING", 2), sub("ACCEPTED", 3)]), 0);
  assert.equal(roundsLeft([sub("CHANGES_REQUESTED", 2)]), 1);
  assert.equal(
    roundsLeft([sub("CHANGES_REQUESTED", 2), sub("CHANGES_REQUESTED", 3)]),
    0,
  );
});

test("killFeeEarned: nothing is owed before the creator has delivered", () => {
  assert.equal(killFeeEarned([]), false);
  assert.equal(killFeeEarned([sub("PENDING", 2)], nov(3)), false);
});

test("killFeeEarned: exhausting the revision rounds earns it", () => {
  assert.equal(
    killFeeEarned(
      [sub("CHANGES_REQUESTED", 2), sub("CHANGES_REQUESTED", 3)],
      nov(4),
    ),
    true,
  );
});

test("killFeeEarned: silence past the review window earns it", () => {
  // A brand that simply stops answering has still had its turn.
  assert.equal(killFeeEarned([sub("PENDING", 2)], nov(9)), true);
  assert.equal(killFeeEarned([sub("PENDING", 2)], nov(5)), false);
});

test("killFeeEarned: an acceptance cancels it outright", () => {
  // There is a full payment owed instead, not a kill fee.
  assert.equal(
    killFeeEarned(
      [sub("CHANGES_REQUESTED", 2), sub("CHANGES_REQUESTED", 3), sub("ACCEPTED", 4)],
      nov(5),
    ),
    false,
  );
});

/* ----------------------------------------------------------------- the words */

test("fundingLine: says where the money is, not what its status is", () => {
  const f = (o: Record<string, unknown>) =>
    ({ amountCents: 100_000, feeBps: 1500, currency: "USD", ...o }) as Parameters<
      typeof fundingLine
    >[0];

  assert.equal(fundingLine(null), "Not funded yet.");
  assert.equal(
    fundingLine(f({ status: "AWAITING" })),
    "Waiting on $1,000 from the brand.",
  );
  assert.equal(
    fundingLine(f({ status: "FUNDED" })),
    "$1,000 is with Stripe, waiting on the post.",
  );
  assert.equal(
    fundingLine(f({ status: "RELEASED", releasedCents: 85_000 })),
    "$850 paid out.",
  );
  assert.equal(
    fundingLine(
      f({ status: "PART_RELEASED", releasedCents: 30_000, returnedCents: 70_000 }),
    ),
    "$300 paid as a kill fee, $700 returned.",
  );
  assert.equal(
    fundingLine(f({ status: "RETURNED", returnedCents: 100_000 })),
    "$1,000 returned to the brand.",
  );
  assert.equal(
    fundingLine(f({ status: "VOID" })),
    "Cancelled before anything was paid.",
  );
});

test("fundingLine: an off-platform payment never claims Stripe is holding it", () => {
  // "An operator saw this land" and "Stripe confirms this landed" are
  // different facts and the console must say which it has.
  assert.equal(
    fundingLine({
      status: "FUNDED",
      amountCents: 100_000,
      feeBps: 1500,
      currency: "USD",
      offPlatform: true,
    }),
    "$1,000 recorded as received, held off-platform.",
  );
});

test("payoutLine: names the commission rather than quietly netting it off", () => {
  assert.equal(payoutLine(100_000, 1500), "$850 to you, after my 15% ($150).");
  assert.equal(payoutLine(100_000, 0), "$1,000 to you.");
});

test("the money formatter keeps the trailing cent", () => {
  // Intl.NumberFormat defaults minimumFractionDigits to 0, which once turned
  // $125.50 into "$125.5" elsewhere in this codebase.
  assert.equal(payoutLine(12_550, 0), "$125.50 to you.");
});

/* -------------------------------------------------------- release judgement */

test("releaseVerdict: nothing is payable before acceptance and a posted link", () => {
  assert.equal(
    releaseVerdict({ accepted: false, postedUrl: "https://x", verification: null })
      .allow,
    false,
  );
  assert.equal(
    releaseVerdict({ accepted: true, postedUrl: null, verification: null }).allow,
    false,
  );
});

test("releaseVerdict: a confirmed post is routine", () => {
  const v = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "verified", exhaustive: true },
  });
  assert.equal(v.allow, true);
  assert.equal(v.allow && v.confidence, "verified");
});

test("releaseVerdict: blocks on disproof — and only on disproof", () => {
  // The platform itself saying the post is not on that account, with the whole
  // public history checked. This is the one case that stops a payout.
  const v = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "not_found", exhaustive: true },
  });
  assert.equal(v.allow, false);
});

test("releaseVerdict: absence of proof is doubt, not refusal", () => {
  // Demanding a verified verdict would strand every creator who posted
  // anywhere but TikTok with work the brand has already accepted and money
  // already sitting at Stripe. That is not caution; it is a product that
  // cannot pay people.
  for (const verification of [
    { outcome: "not_found", exhaustive: false },
    { outcome: "unsupported", exhaustive: false },
    { outcome: "unlinked", exhaustive: false },
    { outcome: "error", exhaustive: false },
    null,
  ]) {
    const v = releaseVerdict({
      accepted: true,
      postedUrl: "https://instagram.com/p/abc",
      verification,
    });
    assert.equal(v.allow, true, JSON.stringify(verification));
    assert.equal(v.allow && v.confidence, "unchecked", JSON.stringify(verification));
  }
});
