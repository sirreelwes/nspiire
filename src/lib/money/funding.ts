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
 * Nspiire's success fee, in basis points, taken off the CREATOR's side — a
 * commission like a manager's, not a surcharge on the brand. Brands paying was
 * ruled out: it would put Nspiire on the other side of the table from the
 * person it represents.
 *
 * 1500 is a PLACEHOLDER. Managers take 10–20% and this sits in the middle of
 * that, but it is a business decision nobody has made yet, so it is an env var
 * and every funding snapshots the rate it was created with.
 */
export const DEFAULT_FEE_BPS = 1500;

/** Above this, a mistyped env var is doing damage rather than setting a price. */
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
 * The configured fee, clamped. A broken env var must not price a deal.
 *
 * The blank check is not pedantry: this repo's own .env.local declares its
 * NSPIIRE_* vars as empty strings, and `Number("")` is 0 — so reading the
 * number straight would have set the platform fee to 0% on every machine
 * where the var exists but was never filled in. A var that is present and
 * empty means unset; a var that genuinely says "0" is honoured.
 */
export function feeBpsFromEnv(raw = process.env.NSPIIRE_FEE_BPS): number {
  if (raw == null || String(raw).trim() === "") return DEFAULT_FEE_BPS;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    return DEFAULT_FEE_BPS;
  }
  return Math.min(n, MAX_FEE_BPS);
}

/** 1500 -> "15%", 1250 -> "12.5%". */
export function describeFee(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0$/, "")}%`;
}

/* ------------------------------------------------------------------- split */

export type Split = {
  /** What the brand committed. */
  grossCents: number;
  /** Nspiire's commission. */
  feeCents: number;
  /** What reaches the creator's bank. */
  netCents: number;
};

/**
 * Gross into fee and net.
 *
 * The fee is rounded and the net is the REMAINDER, never rounded separately —
 * so fee + net is always exactly gross and no cent is invented or lost. Doing
 * both sides independently is how a ledger ends up a penny off and nobody can
 * say which side owns it.
 */
export function splitFor(grossCents: number, feeBps: number): Split {
  const gross = Math.max(0, Math.round(grossCents));
  const bps = Math.min(Math.max(0, Math.round(feeBps)), MAX_FEE_BPS);
  const feeCents = Math.round((gross * bps) / 10_000);
  return { grossCents: gross, feeCents, netCents: gross - feeCents };
}

export type KillSplit = {
  /** Paid to the creator for work they did that was not accepted. */
  creatorCents: number;
  /** Returned to the brand. */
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
  grossCents: number,
  killBps: number = KILL_FEE_BPS,
): KillSplit {
  const gross = Math.max(0, Math.round(grossCents));
  const bps = Math.min(Math.max(0, Math.round(killBps)), 10_000);
  const creatorCents = Math.round((gross * bps) / 10_000);
  return { creatorCents, brandCents: gross - creatorCents };
}

/* ------------------------------------------------------------------- gates */

type FundingLike = {
  status: FundingStatus;
  amountCents: number;
  feeBps: number;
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
  const { netCents } = splitFor(funding.amountCents, funding.feeBps);
  switch (funding.status) {
    case "AWAITING":
      return `Waiting on ${MONEY(funding.amountCents, cur)} from the brand.`;
    case "FUNDED":
      return funding.offPlatform
        ? `${MONEY(funding.amountCents, cur)} recorded as received, held off-platform.`
        : `${MONEY(funding.amountCents, cur)} is with Stripe, waiting on the post.`;
    case "RELEASED":
      return `${MONEY(funding.releasedCents ?? netCents, cur)} paid out.`;
    case "PART_RELEASED":
      return `${MONEY(funding.releasedCents ?? 0, cur)} paid as a kill fee, ${MONEY(
        funding.returnedCents ?? 0,
        cur,
      )} returned.`;
    case "RETURNED":
      return `${MONEY(funding.returnedCents ?? funding.amountCents, cur)} returned to the brand.`;
    case "VOID":
      return "Cancelled before anything was paid.";
  }
}

/** What the creator will actually bank, with the commission named. */
export function payoutLine(
  amountCents: number,
  feeBps: number,
  currency = "USD",
): string {
  const { feeCents, netCents } = splitFor(amountCents, feeBps);
  if (feeCents === 0) return `${MONEY(netCents, currency)} to you.`;
  return `${MONEY(netCents, currency)} to you, after my ${describeFee(feeBps)} (${MONEY(
    feeCents,
    currency,
  )}).`;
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
  | { allow: true; confidence: "verified"; line: string }
  /** Nobody can check it — not a TikTok link, or not connected. A human is
   *  deciding on the creator's word plus whatever they can see. */
  | { allow: true; confidence: "unchecked"; line: string }
  /** Affirmative evidence the post is not there. */
  | { allow: false; line: string };

/**
 * May this be paid out?
 *
 * The rule is: block on DISPROOF, never on the mere absence of proof.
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
 */
export function releaseVerdict(input: {
  accepted: boolean;
  postedUrl: string | null;
  verification: VerificationLike;
}): ReleaseVerdict {
  if (!input.accepted) {
    return { allow: false, line: "The brand hasn't accepted a cut yet." };
  }
  if (!input.postedUrl) {
    return { allow: false, line: "The creator hasn't said where it went up." };
  }
  const v = input.verification;
  if (v?.outcome === "verified") {
    return { allow: true, confidence: "verified", line: "Post confirmed on the platform." };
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
    };
  }
  return {
    allow: true,
    confidence: "unchecked",
    line: "Can't be verified automatically — you're releasing on the link alone.",
  };
}
