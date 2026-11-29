"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOperator } from "@/lib/auth/operator";
import { parseTerms, termsApprovalIsCurrent } from "@/lib/deals/terms";
import {
  InvalidTransitionError,
  transition,
  type DealState,
} from "@/lib/deals/stateMachine";
import {
  canSettle,
  brandFeeBpsFromEnv,
  creatorFeeBpsFromEnv,
  killFeeEarned,
  killSplit,
  openFunding,
  releaseVerdict,
  dealSplit,
} from "@/lib/money/funding";
import {
  StripeNotConfiguredError,
  StripeError,
  refundBrand,
  transferToCreator,
} from "@/lib/money/stripe";
import { readVerification } from "@/lib/content/verify";
import { creatorIdentity } from "@/lib/tiktok/identity";

/**
 * Moving the money, from the console.
 *
 * Every action here is operator-gated, which is `gateMoney` — the one approval
 * gate the blueprint says can never be disabled. Nothing in this product moves
 * money on a timer, on a webhook, or because a rule returned true. A person
 * clicks, and the rules only ever say whether the click is allowed.
 *
 * Two orderings in here are deliberate and worth reading before changing:
 *
 *   1. Stripe is called BEFORE the database is updated. If the write fails
 *      after a successful transfer, the row still says FUNDED and the operator
 *      retries — and the retry carries the same idempotency key, so Stripe
 *      hands back the transfer it already made instead of making a second one.
 *      The other order is unrecoverable: a row that says RELEASED when nothing
 *      was sent is a creator who will never be paid and nobody will know.
 *
 *   2. Status is in the WHERE clause of every settlement, not just checked
 *      beforehand. Two operators on two tabs cannot both release the same
 *      funding: the second updates no rows and says so.
 */

const ACTOR = "system:funding";

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function fail(dealId: string, message: string): never {
  redirect(`/deals/${dealId}?error=${encodeURIComponent(message)}`);
}

function done(dealId: string): never {
  revalidatePath(`/deals/${dealId}`);
  revalidatePath("/deals");
  revalidatePath("/dashboard");
  revalidatePath("/creator");
  revalidatePath("/creator/work");
  revalidatePath("/brand/review");
  redirect(`/deals/${dealId}`);
}

/** Stripe failures are shown, never swallowed: an operator who pressed a money
 *  button is owed the reason. */
function moneyError(e: unknown): string {
  if (e instanceof StripeNotConfiguredError) return e.message;
  if (e instanceof StripeError) return `Stripe refused it: ${e.message}`;
  return "Couldn't move the money. Nothing was changed.";
}

async function dealWithFundings(dealId: string) {
  return prisma.deal.findUnique({
    where: { id: dealId },
    include: {
      creator: {
        select: {
          id: true,
          name: true,
          stripeAccountId: true,
          payoutsEnabled: true,
          // Who is being paid, as opposed to where the money goes. Stripe
          // answers the second and has never answered the first: it confirms
          // a real person with a real bank account, not that the person is
          // the account the brand bought. See lib/tiktok/identity.ts.
          identityVouchedAt: true,
          socials: {
            select: { handle: true, verifiedAt: true, verifiedHandle: true },
          },
        },
      },
      brand: { select: { name: true } },
      fundings: true,
      submissions: { orderBy: { version: "asc" } },
    },
  });
}

/**
 * Ask the brand for the money.
 *
 * Gated on the creator's own approval of the terms, and on the fingerprint
 * being current — the same check that stops a contract going out. The brand
 * must never be asked to pay a number the creator has not agreed to, and the
 * creator must never be told money is coming for terms that changed after they
 * said yes.
 *
 * The fee rate is snapshotted here, at the moment the amount is fixed, so
 * changing the platform rate later cannot restate what either side was shown.
 */
export async function openDealFunding(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  if (!dealId) redirect("/deals");

  const deal = await dealWithFundings(dealId);
  if (!deal) fail(dealId, "No such deal.");

  if (!termsApprovalIsCurrent(deal)) {
    fail(
      dealId,
      deal.termsApprovedAt
        ? "The terms changed after the creator approved them. They approve again before the brand is asked to pay."
        : "The creator hasn't approved these terms yet.",
    );
  }

  const terms = parseTerms(deal.terms);
  if (!terms.amountCents || terms.amountCents <= 0) {
    fail(dealId, "This deal has no amount on it yet.");
  }
  if (openFunding(deal.fundings)) {
    fail(dealId, "There's already a live funding on this deal.");
  }

  await prisma.funding.create({
    data: {
      dealId: deal.id,
      amountCents: terms.amountCents,
      currency: terms.currency,
      // Both sides snapshotted at the moment the amount is fixed, so a later
      // rate change cannot restate what either party was shown.
      creatorFeeBps: creatorFeeBpsFromEnv(),
      brandFeeBps: brandFeeBpsFromEnv(),
    },
  });
  done(dealId);
}

/**
 * The money arrived, but not through Stripe.
 *
 * A bank transfer, a cheque, a deal funded before the rail was live. The
 * product has to work before a lawyer has signed off on Stripe, and a funding
 * nobody can record is a feature nobody can use.
 *
 * Flagged rather than hidden: "an operator saw this land" and "Stripe confirms
 * this landed" are different facts, and the console says which it has. A note
 * is required, because the only record of an off-platform payment is the
 * sentence somebody wrote about it.
 */
export async function recordOffPlatformFunding(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  const fundingId = text(form, "fundingId");
  const note = text(form, "note");
  if (!dealId || !fundingId) redirect("/deals");
  if (!note) fail(dealId, "Say how the money arrived — that note is the only record of it.");

  const claimed = await prisma.funding.updateMany({
    where: { id: fundingId, dealId, status: "AWAITING" },
    data: {
      status: "FUNDED",
      offPlatform: true,
      fundedAt: new Date(),
      note: note.slice(0, 500),
    },
  });
  if (claimed.count !== 1) {
    fail(dealId, "That funding isn't waiting on payment any more. Reload and look again.");
  }
  done(dealId);
}

/**
 * Walk a deal to PAID, each step through transition() so the append-only log
 * stays complete.
 *
 * DELIVERED → INVOICED → PAID rather than a jump, because DEAL_FLOW permits
 * one step at a time and the log is what the terms advisor learns from. With
 * funding-before-work there is no invoice in the billing sense; INVOICED is
 * the existing enum's name for "delivered, money cleared, not yet paid", and
 * renaming an enum the database already holds is a bigger change than this is.
 *
 * Returns what it could not do, rather than throwing — the money has already
 * moved by the time this runs, and a thrown error here would report a failure
 * for an action that mostly succeeded.
 */
async function advanceToPaid(dealId: string, from: DealState): Promise<string | null> {
  const path: DealState[] =
    from === "DELIVERED"
      ? ["INVOICED", "PAID"]
      : from === "INVOICED"
        ? ["PAID"]
        : [];
  if (path.length === 0) {
    return from === "PAID" || from === "RENEWAL_WATCH"
      ? null
      : `The money moved. The deal is still at ${from} — move it by hand when the work is marked delivered.`;
  }
  for (const to of path) {
    try {
      await transition(prisma, { dealId, to, actor: ACTOR, note: "Funding released." });
    } catch (e) {
      return e instanceof InvalidTransitionError
        ? `The money moved, but the deal wouldn't go to ${to}. Move it by hand.`
        : `The money moved, but the deal state didn't follow. Move it by hand.`;
    }
  }
  return null;
}

/**
 * Pay the creator.
 *
 * The end of the whole arrangement: the brand's money has been sitting at
 * Stripe since before the creator started, the brand has accepted the cut, the
 * post is up, and this sends the creator their net.
 *
 * `releaseVerdict()` decides whether it is allowed, and it blocks only on
 * disproof — a post the platform says is not on the account. It does not block
 * on "we couldn't check", because verification is TikTok-only and a creator who
 * posted to Instagram would otherwise never be payable.
 */
export async function releaseFunding(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  const fundingId = text(form, "fundingId");
  if (!dealId || !fundingId) redirect("/deals");

  const deal = await dealWithFundings(dealId);
  if (!deal) fail(dealId, "No such deal.");

  const funding = deal.fundings.find((f) => f.id === fundingId);
  if (!funding) fail(dealId, "No such funding on this deal.");
  if (!canSettle(funding.status, "RELEASED")) {
    fail(dealId, `A funding that is ${funding.status.toLowerCase()} can't be released.`);
  }

  // The accepted cut, and what we know about where it went up.
  const accepted = deal.submissions.filter((s) => s.status === "ACCEPTED");
  const posted = accepted.find((s) => s.postedUrl) ?? accepted[0] ?? null;
  const verdict = releaseVerdict({
    accepted: accepted.length > 0,
    postedUrl: posted?.postedUrl ?? null,
    verification: readVerification(posted?.verification),
    identity: creatorIdentity(deal.creator),
  });
  if (!verdict.allow) fail(dealId, verdict.line);

  const { netCents, platformCents } = dealSplit(
    funding.amountCents,
    funding.creatorFeeBps,
    funding.brandFeeBps,
  );

  let transferId: string | null = null;
  if (!funding.offPlatform) {
    if (!deal.creator.stripeAccountId || !deal.creator.payoutsEnabled) {
      fail(
        dealId,
        `${deal.creator.name} hasn't finished their payout setup, so Stripe has nowhere to send this. Nothing was moved.`,
      );
    }
    try {
      // Stripe first — see the note at the top of this file. The idempotency
      // key is the funding id, so a retry after a failed write returns this
      // same transfer rather than making another one.
      transferId = await transferToCreator({
        fundingId: funding.id,
        dealId: deal.id,
        accountId: deal.creator.stripeAccountId,
        amountCents: netCents,
        currency: funding.currency,
      });
    } catch (e) {
      fail(dealId, moneyError(e));
    }
  }

  const claimed = await prisma.funding.updateMany({
    where: { id: funding.id, status: "FUNDED" },
    data: {
      status: "RELEASED",
      releasedCents: netCents,
      returnedCents: 0,
      transferId,
      releasedAt: new Date(),
      note: funding.offPlatform
        ? `${funding.note ?? ""} Released off-platform; ${platformCents} cents fee retained across both sides.`.trim()
        : funding.note,
    },
  });
  if (claimed.count !== 1) {
    fail(dealId, "Someone else released this a moment ago. Reload and look again.");
  }

  const stateWarning = await advanceToPaid(deal.id, deal.state as DealState);
  if (stateWarning) fail(dealId, stateWarning);
  done(dealId);
}

/**
 * The brand rejected the work after using up its rounds. Pay the kill fee.
 *
 * The creator made the thing, so zero is wrong; it was not accepted, so full
 * is wrong. Their share is whole — Nspiire takes no commission on a kill fee,
 * because there is no placement to have earned one on — and the brand gets the
 * exact remainder.
 *
 * `killFeeEarned()` is the gate: the brand has either spent its revision
 * rounds or left a cut unanswered past the review window. An operator cannot
 * reach for this while the brand still has a turn to take.
 */
export async function releaseKillFee(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  const fundingId = text(form, "fundingId");
  const note = text(form, "note");
  if (!dealId || !fundingId) redirect("/deals");

  const deal = await dealWithFundings(dealId);
  if (!deal) fail(dealId, "No such deal.");
  const funding = deal.fundings.find((f) => f.id === fundingId);
  if (!funding) fail(dealId, "No such funding on this deal.");
  if (!canSettle(funding.status, "PART_RELEASED")) {
    fail(dealId, `A funding that is ${funding.status.toLowerCase()} can't be split.`);
  }
  if (!killFeeEarned(deal.submissions)) {
    fail(
      dealId,
      "The brand still has a revision round or time on the clock, so the kill fee isn't earned yet.",
    );
  }

  // The brand's fee is returned as well — no placement happened, so Nspiire
  // earned nothing on either side.
  const { creatorCents, brandCents } = killSplit(
    funding.amountCents,
    funding.brandFeeBps,
  );

  // A kill fee is money to the creator, so it asks the same question a release
  // does — and asks it harder: there is no post to look at here, nothing was
  // ever published, and the only thing standing behind the payment is who this
  // person is. A deal that dies before a post is also the cheapest way to get
  // paid for somebody else's name.
  const who = creatorIdentity(deal.creator);
  if (creatorCents > 0 && !who.proven && !who.vouched) {
    fail(
      dealId,
      `Nobody has established that ${deal.creator.name} is the creator the brand bought. Connect their account or vouch for them before paying a kill fee.`,
    );
  }

  let transferId: string | null = null;
  let refundId: string | null = null;
  if (!funding.offPlatform) {
    if (creatorCents > 0 && (!deal.creator.stripeAccountId || !deal.creator.payoutsEnabled)) {
      fail(dealId, `${deal.creator.name} hasn't finished their payout setup. Nothing was moved.`);
    }
    if (!funding.paymentIntentId && brandCents > 0) {
      fail(dealId, "This funding has no Stripe payment on it, so there's nothing to refund from.");
    }
    try {
      // The creator's share first. If the refund then fails, the creator has
      // been paid and the brand is owed — which is recoverable by retrying.
      // The other order risks refunding a brand in full and then failing to
      // pay a creator who has already earned it.
      if (creatorCents > 0) {
        transferId = await transferToCreator({
          fundingId: funding.id,
          dealId: deal.id,
          accountId: deal.creator.stripeAccountId as string,
          amountCents: creatorCents,
          currency: funding.currency,
        });
      }
      if (brandCents > 0) {
        refundId = await refundBrand({
          fundingId: funding.id,
          paymentIntentId: funding.paymentIntentId as string,
          amountCents: brandCents,
          reason: "kill-fee",
        });
      }
    } catch (e) {
      fail(dealId, moneyError(e));
    }
  }

  const claimed = await prisma.funding.updateMany({
    where: { id: funding.id, status: "FUNDED" },
    data: {
      status: "PART_RELEASED",
      releasedCents: creatorCents,
      returnedCents: brandCents,
      transferId,
      refundId,
      releasedAt: new Date(),
      returnedAt: new Date(),
      note: note ? note.slice(0, 500) : funding.note,
    },
  });
  if (claimed.count !== 1) {
    fail(dealId, "That funding moved a moment ago. Reload and look again.");
  }
  done(dealId);
}

/**
 * Give it all back.
 *
 * The creator never posted, or the deal died before any work was delivered.
 * Full amount to the brand, nothing to the creator, no fee — there is nothing
 * here for anyone to have earned.
 */
export async function returnFunding(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  const fundingId = text(form, "fundingId");
  const note = text(form, "note");
  if (!dealId || !fundingId) redirect("/deals");
  if (!note) fail(dealId, "Say why it's going back — both sides see this.");

  const deal = await dealWithFundings(dealId);
  if (!deal) fail(dealId, "No such deal.");
  const funding = deal.fundings.find((f) => f.id === fundingId);
  if (!funding) fail(dealId, "No such funding on this deal.");
  if (!canSettle(funding.status, "RETURNED")) {
    fail(dealId, `A funding that is ${funding.status.toLowerCase()} can't be returned.`);
  }

  // Everything that came in goes back, the brand's fee included.
  const returnedCents = dealSplit(
    funding.amountCents,
    funding.creatorFeeBps,
    funding.brandFeeBps,
  ).chargedCents;

  let refundId: string | null = null;
  if (!funding.offPlatform) {
    if (!funding.paymentIntentId) {
      fail(dealId, "This funding has no Stripe payment on it, so there's nothing to refund.");
    }
    try {
      refundId = await refundBrand({
        fundingId: funding.id,
        paymentIntentId: funding.paymentIntentId,
        // The charged total, so the brand's own fee comes back with it.
        // Refunding only the deal would quietly keep a fee on a placement
        // that never happened.
        amountCents: returnedCents,
        reason: "returned",
      });
    } catch (e) {
      fail(dealId, moneyError(e));
    }
  }

  const claimed = await prisma.funding.updateMany({
    where: { id: funding.id, status: "FUNDED" },
    data: {
      status: "RETURNED",
      releasedCents: 0,
      returnedCents,
      refundId,
      returnedAt: new Date(),
      note: note.slice(0, 500),
    },
  });
  if (claimed.count !== 1) {
    fail(dealId, "That funding moved a moment ago. Reload and look again.");
  }
  done(dealId);
}

/** Cancel a request for money the brand never paid. Nothing to move. */
export async function voidFunding(form: FormData): Promise<void> {
  await requireOperator();
  const dealId = text(form, "dealId");
  const fundingId = text(form, "fundingId");
  if (!dealId || !fundingId) redirect("/deals");

  const claimed = await prisma.funding.updateMany({
    where: { id: fundingId, dealId, status: "AWAITING" },
    data: { status: "VOID", note: text(form, "note").slice(0, 500) || null },
  });
  if (claimed.count !== 1) {
    fail(dealId, "That funding has already been paid or cancelled.");
  }
  done(dealId);
}
