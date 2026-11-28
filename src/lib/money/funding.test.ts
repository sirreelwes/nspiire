import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_BRAND_FEE_BPS,
  DEFAULT_CREATOR_FEE_BPS,
  MAX_FEE_BPS,
  brandChargeLine,
  brandFeeBpsFromEnv,
  businessDaysBetween,
  canSettle,
  clearToWork,
  creatorFeeBpsFromEnv,
  dealSplit,
  describeFee,
  fundingLine,
  killFeeEarned,
  killSplit,
  openFunding,
  payoutLine,
  releaseVerdict,
  reviewOverdue,
  roundsLeft,
  roundsUsed,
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

/* ------------------------------------------- dealSplit: the two-sided money */

test("dealSplit: the brand pays the deal plus its share, the creator receives the deal less theirs", () => {
  // A $500 deal at 5% each way. The agreed number stays the agreed number;
  // the brand's fee is added on top of it rather than carved out of it.
  assert.deepEqual(dealSplit(50_000, 500, 500), {
    dealCents: 50_000,
    brandFeeCents: 2_500,
    chargedCents: 52_500,
    creatorFeeCents: 2_500,
    netCents: 47_500,
    platformCents: 5_000,
  });
});

test("dealSplit: what comes in, less what Nspiire keeps, is exactly what goes out", () => {
  // The invariant the whole ledger rests on. Checked across every combination
  // of amount and both rates, because a one-cent gap here is somebody's money
  // and there would be no way to say whose.
  for (const cBps of [0, 250, 500, 1000, 1337, MAX_FEE_BPS]) {
    for (const bBps of [0, 250, 500, 1000, 1337, MAX_FEE_BPS]) {
      for (let deal = 1; deal <= 3_000; deal++) {
        const m = dealSplit(deal, cBps, bBps);
        assert.equal(
          m.chargedCents - m.platformCents,
          m.netCents,
          `${deal}c at ${cBps}/${bBps}`,
        );
        assert.equal(m.creatorFeeCents + m.netCents, m.dealCents);
        assert.equal(m.dealCents + m.brandFeeCents, m.chargedCents);
        assert.equal(m.creatorFeeCents + m.brandFeeCents, m.platformCents);
      }
    }
  }
});

test("dealSplit: the two sides are independent dials", () => {
  // Nothing requires them to be equal; they just are today.
  const creatorOnly = dealSplit(50_000, 1000, 0);
  assert.equal(creatorOnly.chargedCents, 50_000);
  assert.equal(creatorOnly.netCents, 45_000);
  assert.equal(creatorOnly.platformCents, 5_000);

  const brandOnly = dealSplit(50_000, 0, 1000);
  assert.equal(brandOnly.chargedCents, 55_000);
  assert.equal(brandOnly.netCents, 50_000);
  assert.equal(brandOnly.platformCents, 5_000);
});

test("dealSplit: zero on both sides moves the deal untouched", () => {
  assert.deepEqual(dealSplit(50_000, 0, 0), {
    dealCents: 50_000,
    brandFeeCents: 0,
    chargedCents: 50_000,
    creatorFeeCents: 0,
    netCents: 50_000,
    platformCents: 0,
  });
});

test("dealSplit: an absurd rate is clamped on either side, never applied", () => {
  const m = dealSplit(10_000, 9999, 9999);
  assert.equal(m.creatorFeeCents, 5_000);
  assert.equal(m.brandFeeCents, 5_000);
  assert.equal(m.netCents, 5_000);
  assert.equal(m.chargedCents, 15_000);
});

test("dealSplit: nonsense amounts floor at zero rather than going negative", () => {
  for (const bad of [0, -500]) {
    const m = dealSplit(bad, 500, 500);
    assert.equal(m.dealCents, 0);
    assert.equal(m.chargedCents, 0);
    assert.equal(m.netCents, 0);
    assert.equal(m.platformCents, 0);
  }
});

test("dealSplit: awkward amounts round without drifting", () => {
  const m = dealSplit(33_333, 500, 500);
  assert.equal(m.creatorFeeCents, 1_667);
  assert.equal(m.netCents, 31_666);
  assert.equal(m.brandFeeCents, 1_667);
  assert.equal(m.chargedCents, 35_000);
  assert.equal(m.chargedCents - m.platformCents, m.netCents);
});

test("dealSplit: chargedCents is what Stripe will report on the webhook", () => {
  // Pinned deliberately. The webhook compares Stripe's amount_total against
  // this number, and comparing against the deal instead would reject every
  // correct payment and strand the whole money loop at AWAITING.
  assert.equal(dealSplit(50_000, 500, 500).chargedCents, 52_500);
  assert.equal(dealSplit(15_000, 500, 500).chargedCents, 15_750);
});

/* -------------------------------------------------------- killSplit: no fee */

test("killSplit: the creator's share is whole and Nspiire takes nothing", () => {
  // There is no completed placement to earn a commission on, and skimming a
  // consolation payment would be indefensible.
  assert.deepEqual(killSplit(100_000), { creatorCents: 30_000, brandCents: 70_000 });
  assert.deepEqual(killSplit(33_333), { creatorCents: 10_000, brandCents: 23_333 });
  assert.deepEqual(killSplit(100_000, 0, 10_000), {
    creatorCents: 100_000,
    brandCents: 0,
  });
  assert.deepEqual(killSplit(100_000, 0, 0), {
    creatorCents: 0,
    brandCents: 100_000,
  });
});

test("killSplit: the brand's own fee comes back as well", () => {
  // A platform that kept its cut of a deal that died is the exact complaint
  // creators and brands both make about the comparable sites. Nspiire earned
  // nothing on either side, so everything that is not the creator's share goes
  // back — including the 5% the brand paid on top.
  const k = killSplit(100_000, 500);
  assert.equal(k.creatorCents, 30_000);
  assert.equal(k.brandCents, 75_000); // 105,000 charged less the kill fee
  assert.equal(k.creatorCents + k.brandCents, 105_000);
});

test("killSplit: adds up to the charged total exactly, never the deal", () => {
  for (const bBps of [0, 500, 1000]) {
    for (let deal = 1; deal <= 5_000; deal++) {
      const charged = dealSplit(deal, 0, bBps).chargedCents;
      const k = killSplit(deal, bBps);
      assert.equal(k.creatorCents + k.brandCents, charged, `${deal}c at ${bBps}`);
    }
  }
});

/* ------------------------------------------------------------ the fee dial */

test("the fee dials: a blank var falls back instead of meaning zero", () => {
  // This is the bug these tests exist for. Number("") is 0, and this repo's own
  // .env.local declares every NSPIIRE_* var as an empty string — so reading a
  // var straight would set that side's fee to 0% on every machine where it is
  // present but unfilled. Both sides, because there are two of them now and
  // only testing one is how the other silently goes to zero.
  for (const read of [creatorFeeBpsFromEnv, brandFeeBpsFromEnv]) {
    const fallback = read(undefined);
    assert.equal(read(""), fallback);
    assert.equal(read("   "), fallback);
  }
  assert.equal(creatorFeeBpsFromEnv(undefined), DEFAULT_CREATOR_FEE_BPS);
  assert.equal(brandFeeBpsFromEnv(undefined), DEFAULT_BRAND_FEE_BPS);
});

test("the fee dials: an explicit zero IS honoured on either side", () => {
  // Waiving one side's fee is a real decision and must be expressible.
  assert.equal(creatorFeeBpsFromEnv("0"), 0);
  assert.equal(brandFeeBpsFromEnv("0"), 0);
});

test("the fee dials: unparseable values fall back rather than guessing", () => {
  for (const [read, fallback] of [
    [creatorFeeBpsFromEnv, DEFAULT_CREATOR_FEE_BPS],
    [brandFeeBpsFromEnv, DEFAULT_BRAND_FEE_BPS],
  ] as const) {
    assert.equal(read("fifteen"), fallback);
    assert.equal(read("-500"), fallback);
    assert.equal(read("1500.5"), fallback);
  }
});

test("the fee dials: a sane value is used and an absurd one is clamped", () => {
  assert.equal(creatorFeeBpsFromEnv("250"), 250);
  assert.equal(brandFeeBpsFromEnv("750"), 750);
  assert.equal(creatorFeeBpsFromEnv("90000"), MAX_FEE_BPS);
  assert.equal(brandFeeBpsFromEnv("90000"), MAX_FEE_BPS);
});

test("the default is 5% a side, 10% of the deal in total", () => {
  assert.equal(DEFAULT_CREATOR_FEE_BPS, 500);
  assert.equal(DEFAULT_BRAND_FEE_BPS, 500);
  assert.equal(describeFee(DEFAULT_CREATOR_FEE_BPS), "5%");
  const m = dealSplit(50_000, DEFAULT_CREATOR_FEE_BPS, DEFAULT_BRAND_FEE_BPS);
  assert.equal(m.platformCents, 5_000); // 10% of the $500 deal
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
  // 5% a side on a $1,000 deal: the brand is charged $1,050, and that is the
  // amount in flight while it is in flight.
  const f = (o: Record<string, unknown>) =>
    ({
      amountCents: 100_000,
      creatorFeeBps: 500,
      brandFeeBps: 500,
      currency: "USD",
      ...o,
    }) as Parameters<typeof fundingLine>[0];

  assert.equal(fundingLine(null), "Not funded yet.");
  assert.equal(
    fundingLine(f({ status: "AWAITING" })),
    "Waiting on $1,050 from the brand.",
  );
  assert.equal(
    fundingLine(f({ status: "FUNDED" })),
    "$1,050 is with Stripe, waiting on the post.",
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
    fundingLine(f({ status: "RETURNED", returnedCents: 105_000 })),
    "$1,050 returned to the brand.",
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
      creatorFeeBps: 500,
      brandFeeBps: 0,
      currency: "USD",
      offPlatform: true,
    }),
    "$1,000 recorded as received, held off-platform.",
  );
});

test("payoutLine: names the commission rather than quietly netting it off", () => {
  assert.equal(payoutLine(100_000, 500), "$950 to you, after Nspiire’s 5% ($50).");
  assert.equal(payoutLine(100_000, 0), "$1,000 to you.");
});

test("brandChargeLine: the fee is named before the brand pays it", () => {
  // The brand-side complaint about every comparable marketplace is a surprise
  // line on a bill. This is the sentence that prevents it.
  assert.equal(
    brandChargeLine(50_000, 500),
    "$500 to the creator, plus Nspiire’s 5% ($25). You pay $525.",
  );
  assert.equal(brandChargeLine(50_000, 0), "$500 to fund.");
});

test("the two sides are told different true things about the same deal", () => {
  // Neither side is quoted a number that includes the other's fee.
  assert.equal(payoutLine(50_000, 500), "$475 to you, after Nspiire’s 5% ($25).");
  assert.equal(
    brandChargeLine(50_000, 500),
    "$500 to the creator, plus Nspiire’s 5% ($25). You pay $525.",
  );
});

test("the money formatter keeps the trailing cent", () => {
  // Intl.NumberFormat defaults minimumFractionDigits to 0, which once turned
  // $125.50 into "$125.5" elsewhere in this codebase.
  assert.equal(payoutLine(12_550, 0), "$125.50 to you.");
});

/* -------------------------------------------------------- release judgement */

/** Identity settled, so these tests are about the POST. The identity gate has
 *  its own tests below. */
const PROVEN = { proven: true, vouched: false };

test("releaseVerdict: nothing is payable before acceptance and a posted link", () => {
  assert.equal(
    releaseVerdict({
      accepted: false,
      postedUrl: "https://x",
      verification: null,
      identity: PROVEN,
    }).allow,
    false,
  );
  assert.equal(
    releaseVerdict({
      accepted: true,
      postedUrl: null,
      verification: null,
      identity: PROVEN,
    }).allow,
    false,
  );
});

test("releaseVerdict: a confirmed post is routine", () => {
  const v = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "verified", exhaustive: true },
    identity: PROVEN,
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
    identity: PROVEN,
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
      identity: PROVEN,
    });
    assert.equal(v.allow, true, JSON.stringify(verification));
    assert.equal(v.allow && v.confidence, "unchecked", JSON.stringify(verification));
  }
});

test("releaseVerdict: an unidentified creator is not payable, however good the post is", () => {
  // The impersonation case. Everything about the work checks out — the brand
  // accepted a cut, the link is live, the platform confirms the post — and
  // none of that says the person being paid is the creator the brand bought.
  const v = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "verified", exhaustive: true },
    identity: { proven: false, vouched: false },
  });
  assert.equal(v.allow, false);
  assert.match(v.line, /Nobody has established/);
});

test("releaseVerdict: a vouch releases, and says it was a vouch every time", () => {
  const vouched = { proven: false, vouched: true };

  const confirmed = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "verified", exhaustive: true },
    identity: vouched,
  });
  assert.equal(confirmed.allow, true);
  // A confirmed post on an unproven identity is exactly what an impostor
  // produces, so the caveat has to survive the happy path.
  assert.match(confirmed.allow ? (confirmed.caveat ?? "") : "", /vouched, not proven/);

  const unchecked = releaseVerdict({
    accepted: true,
    postedUrl: "https://instagram.com/p/abc",
    verification: null,
    identity: vouched,
  });
  assert.equal(unchecked.allow, true);
  assert.match(unchecked.allow ? (unchecked.caveat ?? "") : "", /vouched, not proven/);
});

test("releaseVerdict: a proven identity carries no caveat", () => {
  const v = releaseVerdict({
    accepted: true,
    postedUrl: "https://tiktok.com/@a/video/1",
    verification: { outcome: "verified", exhaustive: true },
    identity: PROVEN,
  });
  assert.equal(v.allow && v.caveat, undefined);
});

test("releaseVerdict: the work is still checked first", () => {
  // Order matters for what the operator reads. "The brand hasn't accepted a
  // cut yet" is the useful sentence at that moment; who the creator is becomes
  // the question once there is money about to move.
  const v = releaseVerdict({
    accepted: false,
    postedUrl: null,
    verification: null,
    identity: { proven: false, vouched: false },
  });
  assert.equal(v.allow, false);
  assert.match(v.line, /accepted a cut/);
});
