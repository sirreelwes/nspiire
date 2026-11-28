/**
 * The money, as rules.
 *
 * One product decision sits under all of this: the brand's money leaves the
 * brand BEFORE the creator makes anything, and reaches the creator only once
 * the post is verified. The creator never works on spec. The brand never pays
 * for a post that did not happen. Nspiire holds nothing at any point — between
 * those two moments the funds are at Stripe.
 *
 * Deliberately pure, like guardrails.ts and calls/match.ts: integers, dates
 * and comparisons, no Prisma and no network. Everything here is a fact you can
 * check by hand, which matters more than usual when the subject is somebody
 * else's money.
 *
 * The money NEVER moves because of a rule in this file. Every mover is an
 * operator action — `gateMoney` cannot be disabled, and these functions only
 * say what is permitted, never do it.
 */

/**
 * Mirrors FundingStatus in prisma/schema.prisma. Kept local so this module
 * typechecks before `prisma generate` has run, the same reason stateMachine.ts
 * mirrors DealState. Change one, change both.
 */
export type FundingStatus =
  | "AWAITING"
  | "FUNDED"
  | "RELEASED"
  | "PART_RELEASED"
  | "RETURNED"
  | "VOID";

/**
 * What may follow what.
 *
 * RELEASED, PART_RELEASED and RETURNED are terminal. Money that has moved does
 * not un-move: a correction is a new funding plus a note, never an edit, so the
 * row an accountant reads is the row of what happened.
 */
export const FUNDING_FLOW: Record<FundingStatus, FundingStatus[]> = {
  AWAITING: ["FUNDED", "VOID"],
  FUNDED: ["RELEASED", "PART_RELEASED", "RETURNED"],
  RELEASED: [],
  PART_RELEASED: [],
  RETURNED: [],
  VOID: [],
};

export function canSettle(from: FundingStatus, to: FundingStatus): boolean {
  return FUNDING_FLOW[from]?.includes(to) ?? false;
}

export class InvalidSettlementError extends Error {
  constructor(from: FundingStatus, to: FundingStatus) {
    super(`A funding cannot go ${from} → ${to}.`);
  }
}

/* ------------------------------------------------------------------ dials */

/**
 * Nspiire's success fee: 10% of a deal, charged HALF TO EACH SIDE — 5% off the
 * creator's payout and 5% added to the brand's bill. Decided 2026-11-27.
 *
 * Splitting it was Wes's call, and it is better than the 10%-off-the-creator
 * it replaced. The earlier rule was that brands must not pay, on the grounds
 * that taking money from the brand puts Nspiire across the table from the
 * person it represents — but that reasoning only holds when the brand pays
 * INSTEAD of the creator. Shared, it does the opposite: the creator's side
 * halves, and the creator is the scarce party this product has to win.
 *
 * Why the total is still 10% of the deal, and the earlier reasoning for it:
 *
 * The rate follows from who this is for. Nspiire's whole premise is creators
 * WITHOUT managers — and a creator without one has usually already declined to
 * give 15–20% to somebody who would at least pitch, negotiate and chase on
 * their behalf. Nspiire does not negotiate: the brand states a band and the
 * creator decides. Charging a manager's rate for less than a manager's job is
 * the one pricing mistake this product cannot afford, because the person being
 * overcharged is the person it claims to represent. The comparison a creator
 * will actually make is against the direct marketplaces, which sit at 10%.
 *
 * It clears costs with room: after Stripe (2.9% + 30c on the charge, 0.25% +
 * 25c on the payout, $2 per active Express account per month) 10% nets ~6% of
 * a card-funded deal and ~9% of an ACH one, and breaks even at $38. There is
 * no cost of goods beyond that.
 *
 * Direction matters too. Raising this later is survivable and, because every
 * funding snapshots its own rate, it never restates a deal either side has
 * seen. Cutting it after creators have anchored on a number is not.
 *
 * Known soft spot: on a sub-$150 card deal the margin is a few dollars. If
 * small deals turn out to dominate, the answer is a minimum fee, not a higher
 * percentage — a floor costs a $120 deal something explicable, where 15%
 * costs every creator on the roster their goodwill.
 *
 * One thing the split changes that is worth knowing: the brand's fee is added
 * ON TOP of the deal rather than taken out of it, so a brand that agreed $500
 * is charged $525. The alternative — deducting both fees from one $500 charge
 * — would mean the creator's "$500 deal" quietly became $450, which is the
 * sort of arithmetic that makes a marketplace feel like it is skimming. The
 * agreed number is what the creator is owed before their own fee, full stop.
 *
 * The two sides are separate dials, not one halved, so one can move without
 * the other. They are not required to be equal; they just are today.
 */
export const DEFAULT_CREATOR_FEE_BPS = 500;
export const DEFAULT_BRAND_FEE_BPS = 500;

/** Above this, on either side, a mistyped env var is doing damage. */
export const MAX_FEE_BPS = 5000;

/**
 * What the brand pays a creator who delivered work they then rejected, as a
 * share of the deal, once the revision rounds are used up.
 *
 * Zero is wrong: they made the thing. Full is wrong: it was not accepted. 30%
 * is the compromise, and the number is here rather than inline so that
 * changing it is one edit and one conversation.
 */
export const KILL_FEE_BPS = 3000;

/**
 * How many times a brand may send a cut back before they must either accept it
 * or release the kill fee. Unlimited "changes requested" is how a creator ends
 * up working for free one revision at a time.
 */
export const REVISION_ROUNDS = 2;

/**
 * Business days a brand has to review a cut. After this the creator has
 * delivered as far as the money is concerned — otherwise stalling is a free
 * option held entirely by the side with the cash.
 *
 * Note what this does NOT do: it does not accept the content, and it does not
 * release anything. It makes the kill fee earned. A human still clicks.
 */
export const REVIEW_DAYS = 5;

/**
 * How long a post is expected to stay up. Verification re-checks, and a post
 * that vanishes inside the window is recorded on the deal.
 *
 * Deliberately NOT a clawback. Reversing a payment a creator has already spent
 * is hostile, hard to enforce, and would make every payout feel provisional —
 * which is the feeling this whole design exists to remove.
 */
export const LIVE_WINDOW_DAYS = 30;

/**
 * A configured rate, clamped. A broken env var must not price a deal.
 *
 * The blank check is not pedantry: this repo's own .env.local declares its
 * NSPIIRE_* vars as empty strings, and `Number("")` is 0 — so reading the
 * number straight would have set the platform fee to 0% on every machine
 * where the var exists but was never filled in. A var that is present and
 * empty means unset; a var that genuinely says "0" is honoured, because
 * waiving one side's fee is a real decision and has to be expressible.
 */
function rateFromEnv(raw: string | undefined, fallback: number): number {
  if (raw == null || String(raw).trim() === "") return fallback;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) return fallback;
  return Math.min(n, MAX_FEE_BPS);
}

/** The creator's side, from NSPIIRE_CREATOR_FEE_BPS. */
export function creatorFeeBpsFromEnv(
  raw = process.env.NSPIIRE_CREATOR_FEE_BPS,
): number {
  return rateFromEnv(raw, DEFAULT_CREATOR_FEE_BPS);
}

/** The brand's side, from NSPIIRE_BRAND_FEE_BPS. */
export function brandFeeBpsFromEnv(
  raw = process.env.NSPIIRE_BRAND_FEE_BPS,
): number {
  return rateFromEnv(raw, DEFAULT_BRAND_FEE_BPS);
}

/** 500 -> "5%", 1250 -> "12.5%". */
export function describeFee(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0$/, "")}%`;
}

/* ------------------------------------------------------------------- split */

export type DealSplit = {
  /** The agreed placement price — the number the two sides shook on. */
  dealCents: number;
  /** Nspiire's fee to the brand, added ON TOP of the deal. */
  brandFeeCents: number;
  /** What the brand's card or bank is actually charged. */
  chargedCents: number;
  /** Nspiire's fee to the creator, taken OFF the deal. */
  creatorFeeCents: number;
  /** What reaches the creator's bank. */
  netCents: number;
  /** What Nspiire keeps: both fees. */
  platformCents: number;
};

/**
 * One deal, split both ways. The single definition of the money.
 *
 * Two rates, because the fee is charged half to each side: the brand pays the
 * deal plus its share, the creator receives the deal less theirs. Neither side
 * is told a number that includes the other's fee, and neither is quietly
 * carrying the whole cost.
 *
 * Each fee is rounded and the counterpart is the REMAINDER, never rounded
 * separately — so `creatorFee + net` is exactly the deal, and
 * `charged - platform` is exactly the net. Rounding both sides independently
 * is how a ledger ends up a penny off with nobody able to say which side owns
 * it, and here the penny would be somebody's actual money.
 *
 * The invariant that matters: what comes in, minus what Nspiire keeps, is
 * exactly what goes out. It holds by construction rather than by arithmetic
 * luck, because `chargedCents` is built from the same two rounded fees that
 * `platformCents` is.
 */
export function dealSplit(
  dealCents: number,
  creatorFeeBps: number,
  brandFeeBps: number,
): DealSplit {
  const deal = Math.max(0, Math.round(dealCents));
  const cBps = Math.min(Math.max(0, Math.round(creatorFeeBps)), MAX_FEE_BPS);
  const bBps = Math.min(Math.max(0, Math.round(brandFeeBps)), MAX_FEE_BPS);

  const creatorFeeCents = Math.round((deal * cBps) / 10_000);
  const brandFeeCents = Math.round((deal * bBps) / 10_000);

  return {
    dealCents: deal,
    brandFeeCents,
    chargedCents: deal + brandFeeCents,
    creatorFeeCents,
    netCents: deal - creatorFeeCents,
    platformCents: creatorFeeCents + brandFeeCents,
  };
}

export type KillSplit = {
  /** Paid to the creator for work they did that was not accepted. */
  creatorCents: number;
  /** Returned to the brand, their own fee included. */
  brandCents: number;
};

/**
 * A rejected deal, split.
 *
 * Nspiire takes NO fee on a kill fee. There is no completed placement to earn
 * a commission on, and skimming a consolation payment would be indefensible.
 * The creator's share is whole and the brand gets the exact remainder.
 */
export function killSplit(
  dealCents: number,
  brandFeeBps: number = 0,
  killBps: number = KILL_FEE_BPS,
): KillSplit {
  const deal = Math.max(0, Math.round(dealCents));
  const bps = Math.min(Math.max(0, Math.round(killBps)), 10_000);
  const creatorCents = Math.round((deal * bps) / 10_000);
  // The brand's own fee comes back as well. No placement happened, so Nspiire
  // earned nothing on either side — and a platform that kept its cut of a deal
  // that died is the complaint creators and brands both make about the sites
  // this one is trying to beat. Everything that came in that is not the
  // creator's share goes back.
  const bFee = Math.min(Math.max(0, Math.round(brandFeeBps)), MAX_FEE_BPS);
  const chargedCents = deal + Math.round((deal * bFee) / 10_000);
  return { creatorCents, brandCents: chargedCents - creatorCents };
}

/* ------------------------------------------------------------------- gates */

type FundingLike = {
  status: FundingStatus;
  amountCents: number;
  creatorFeeBps: number;
  brandFeeBps: number;
  offPlatform?: boolean;
};

/**
 * The one funding that is live on a deal, if any.
 *
 * A deal can accumulate fundings over its life — one returned, then another —
 * so "the funding" is always the newest that has not ended. Enforced here
 * rather than by a unique constraint, which a refund-and-refund-again would
 * fight.
 */
export function openFunding<T extends { status: FundingStatus; createdAt: Date }>(
  fundings: T[],
): T | null {
  const live = fundings.filter(
    (f) => f.status === "AWAITING" || f.status === "FUNDED",
  );
  if (live.length === 0) return null;
  return live.reduce((newest, f) =>
    f.createdAt.getTime() > newest.createdAt.getTime() ? f : newest,
  );
}

/**
 * May the creator start making this? The whole point of the design.
 *
 * Only FUNDED. Not AWAITING — a brand that has said it will pay has not paid,
 * and the gap between those is exactly where speculative work happens.
 */
export function clearToWork(funding: { status: FundingStatus } | null): boolean {
  return funding?.status === "FUNDED";
}

/* -------------------------------------------------------------- deadlines */

/**
 * Business days between two instants, counting Mon–Fri and ignoring holidays.
 *
 * Holidays are left out on purpose: a holiday calendar is per-country, goes
 * stale, and getting it wrong would move a deadline that decides who is owed
 * money. Five working days is generous enough to absorb one.
 */
export function businessDaysBetween(from: Date, to: Date): number {
  if (to.getTime() <= from.getTime()) return 0;
  let days = 0;
  const cursor = new Date(from.getTime());
  cursor.setHours(0, 0, 0, 0);
  const end = new Date(to.getTime());
  end.setHours(0, 0, 0, 0);
  while (cursor.getTime() < end.getTime()) {
    cursor.setDate(cursor.getDate() + 1);
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) days++;
  }
  return days;
}

/** True once the brand has had its working week with a cut and said nothing. */
export function reviewOverdue(
  submittedAt: Date,
  now: Date = new Date(),
  days: number = REVIEW_DAYS,
): boolean {
  return businessDaysBetween(submittedAt, now) >= days;
}

type SubmissionLike = {
  status: "PENDING" | "ACCEPTED" | "CHANGES_REQUESTED";
  createdAt: Date;
};

/** How many times this brand has sent a cut back. */
export function roundsUsed(submissions: SubmissionLike[]): number {
  return submissions.filter((s) => s.status === "CHANGES_REQUESTED").length;
}

/** Rounds left before the brand must accept or pay the kill fee. */
export function roundsLeft(
  submissions: SubmissionLike[],
  rounds: number = REVISION_ROUNDS,
): number {
  return Math.max(0, rounds - roundsUsed(submissions));
}

/**
 * Has the creator earned the kill fee?
 *
 * Two ways, and both are the brand having had its chance: they used their
 * revision rounds and still did not accept, or they left a cut unanswered past
 * the review window. Either way the creator made and delivered the work.
 *
 * This authorizes a human to release it. It releases nothing by itself.
 */
export function killFeeEarned(
  submissions: SubmissionLike[],
  now: Date = new Date(),
): boolean {
  if (submissions.length === 0) return false;
  if (submissions.some((s) => s.status === "ACCEPTED")) return false;
  if (roundsLeft(submissions) === 0) return true;
  const waiting = submissions.filter((s) => s.status === "PENDING");
  return waiting.some((s) => reviewOverdue(s.createdAt, now));
}

/* ------------------------------------------------------------------- words */

const MONEY = (cents: number, currency = "USD") =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);

/**
 * One line about where the money is, said the same way on all three surfaces.
 *
 * Phrased as facts about location, not status words: "with Stripe, waiting on
 * the post" tells a creator something, "FUNDED" does not.
 */
export function fundingLine(
  funding:
    | (FundingLike & {
        currency?: string;
        releasedCents?: number | null;
        returnedCents?: number | null;
      })
    | null,
): string {
  if (!funding) return "Not funded yet.";
  const cur = funding.currency ?? "USD";
  // The charged total, not the deal: while money is in flight, the amount that
  // matters is the amount actually held, and that includes the brand's fee.
  const { netCents, chargedCents } = dealSplit(
    funding.amountCents,
    funding.creatorFeeBps,
    funding.brandFeeBps,
  );
  switch (funding.status) {
    case "AWAITING":
      return `Waiting on ${MONEY(chargedCents, cur)} from the brand.`;
    case "FUNDED":
      return funding.offPlatform
        ? `${MONEY(chargedCents, cur)} recorded as received, held off-platform.`
        : `${MONEY(chargedCents, cur)} is with Stripe, waiting on the post.`;
    case "RELEASED":
      return `${MONEY(funding.releasedCents ?? netCents, cur)} paid out.`;
    case "PART_RELEASED":
      return `${MONEY(funding.releasedCents ?? 0, cur)} paid as a kill fee, ${MONEY(
        funding.returnedCents ?? 0,
        cur,
      )} returned.`;
    case "RETURNED":
      return `${MONEY(funding.returnedCents ?? chargedCents, cur)} returned to the brand.`;
    case "VOID":
      return "Cancelled before anything was paid.";
  }
}

/** What the creator will actually bank, with the commission named. */
export function payoutLine(
  dealCents: number,
  creatorFeeBps: number,
  currency = "USD",
): string {
  const { creatorFeeCents, netCents } = dealSplit(dealCents, creatorFeeBps, 0);
  if (creatorFeeCents === 0) return `${MONEY(netCents, currency)} to you.`;
  return `${MONEY(netCents, currency)} to you, after Nspiire’s ${describeFee(
    creatorFeeBps,
  )} (${MONEY(creatorFeeCents, currency)}).`;
}

/**
 * The brand's side of the same deal.
 *
 * Says the fee out loud and separately, before they pay it. The brand-side
 * complaint about every comparable marketplace is a surprise line on a bill,
 * so the number a brand is charged should never be the first place they learn
 * what the fee was.
 */
export function brandChargeLine(
  dealCents: number,
  brandFeeBps: number,
  currency = "USD",
): string {
  const { dealCents: deal, brandFeeCents, chargedCents } = dealSplit(
    dealCents,
    0,
    brandFeeBps,
  );
  if (brandFeeCents === 0) return `${MONEY(deal, currency)} to fund.`;
  return `${MONEY(deal, currency)} to the creator, plus Nspiire’s ${describeFee(
    brandFeeBps,
  )} (${MONEY(brandFeeCents, currency)}). You pay ${MONEY(chargedCents, currency)}.`;
}

/* -------------------------------------------------------- release judgement */

/**
 * Structurally typed rather than importing PostVerification, so this module
 * stays free of the content layer and keeps typechecking before the Prisma
 * client exists. Only two fields matter to the money.
 */
type VerificationLike = { outcome: string; exhaustive: boolean } | null;

export type ReleaseVerdict =
  /** Verified on the platform. Releasing is routine. */
  | { allow: true; confidence: "verified"; line: string; caveat?: string }
  /** Nobody can check it — not a TikTok link, or not connected. A human is
   *  deciding on the creator's word plus whatever they can see. */
  | { allow: true; confidence: "unchecked"; line: string; caveat?: string }
  /** Affirmative evidence the post is not there, or nobody has established who
   *  is being paid. */
  | { allow: false; line: string };

/**
 * Who is being paid, as two separate facts. From creatorIdentity() in
 * lib/tiktok/identity.ts; structurally typed here for the same reason
 * VerificationLike is.
 *
 * `proven` is the platform's answer: an OAuth round trip came back naming the
 * account this creator's row claims. `vouched` is an operator's: they
 * satisfied themselves some other way and said so, on the record.
 */
type IdentityLike = { proven: boolean; vouched: boolean };

/**
 * May this be paid out?
 *
 * Two different rules, because there are two different questions and they do
 * not deserve the same answer.
 *
 * On the POST: block on DISPROOF, never on the mere absence of proof.
 *
 * Requiring a "verified" verdict sounds safer and is not. Verification only
 * works on TikTok, and only on connected accounts — so a hard requirement
 * would strand every creator who posted to Instagram with work the brand has
 * already accepted and money already sitting at Stripe. That is not caution,
 * it is a product that cannot pay people.
 *
 * What does block is `not_found` with the whole public history scanned, which
 * is the one case where the platform itself is saying the post is not on that
 * account. Everything softer is surfaced as doubt for the operator to weigh,
 * because `gateMoney` means a human is looking anyway.
 *
 * On the PERSON: the absence of proof DOES block, and this is the one hard
 * gate in the file.
 *
 * The asymmetry is the whole point. "We could not check this post" is a gap in
 * our tooling — one platform is connected and the creator cannot be held
 * responsible for that. "Nobody has established who this is" is a gap in the
 * deal: the brand funded an audience on the strength of a handle somebody
 * typed, and paying out before that handle is anybody's is how a stranger gets
 * paid for a creator's name. Unlike a post, it is also always fixable before
 * the money moves — one OAuth round trip, or one operator who looks and
 * vouches — so blocking strands nobody who is real.
 *
 * A vouch releases, and is reported as a vouch in `caveat` every time. An
 * operator who paid on their own say-so should be able to find that out later,
 * and so should the next operator.
 */
export function releaseVerdict(input: {
  accepted: boolean;
  postedUrl: string | null;
  verification: VerificationLike;
  identity: IdentityLike;
}): ReleaseVerdict {
  if (!input.accepted) {
    return { allow: false, line: "The brand hasn't accepted a cut yet." };
  }
  if (!input.postedUrl) {
    return { allow: false, line: "The creator hasn't said where it went up." };
  }
  if (!input.identity.proven && !input.identity.vouched) {
    return {
      allow: false,
      line:
        "Nobody has established that this is the creator the brand bought: no connected account proves the handle, and no operator has vouched. Connect the account, or vouch for them on their page.",
    };
  }
  // Released on a person's judgement rather than the platform's. Said out loud
  // on every verdict it applies to, including the ones where the post itself
  // checks out — a confirmed post on an unproven identity is precisely the
  // combination an impostor produces.
  const caveat = input.identity.proven
    ? undefined
    : "Identity is vouched, not proven — no connected account confirms this handle.";
  const v = input.verification;
  if (v?.outcome === "verified") {
    return {
      allow: true,
      confidence: "verified",
      line: "Post confirmed on the platform.",
      caveat,
    };
  }
  if (v?.outcome === "not_found" && v.exhaustive) {
    return {
      allow: false,
      line: "Not on that account — the whole public history was checked.",
    };
  }
  if (v?.outcome === "not_found") {
    return {
      allow: true,
      confidence: "unchecked",
      line: "Not in the last 60 posts. Older than that, or taken down — check before releasing.",
      caveat,
    };
  }
  return {
    allow: true,
    confidence: "unchecked",
    line: "Can't be verified automatically — you're releasing on the link alone.",
    caveat,
  };
}
