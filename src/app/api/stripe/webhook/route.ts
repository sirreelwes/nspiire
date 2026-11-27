import { prisma } from "@/lib/prisma";
import { dealSplit } from "@/lib/money/funding";
import {
  SignatureError,
  readCheckoutCompleted,
  stripeConfigured,
  verifyWebhook,
} from "@/lib/money/stripe";

/**
 * Stripe tells us the brand paid.
 *
 * This is the only route in the product an unauthenticated stranger can POST
 * to that changes anything about money, and what it changes is the fact that
 * clears a creator to start working. So the order of operations here is the
 * security property:
 *
 *   1. read the body as raw TEXT, never parsed first
 *   2. verify the HMAC signature over those exact bytes
 *   3. only then parse it and touch the database
 *
 * Step 1 matters as much as step 2: JSON.parse followed by re-serialisation
 * would change the bytes (key order, unicode escapes, whitespace) and the
 * signature would no longer verify the thing that was actually signed.
 *
 * Nothing in the payload is believed on its own. The event supplies ids; the
 * funding row supplies the amount and the status. A webhook body is an
 * assertion from outside the system, and the amount a brand owes is not
 * something the outside gets to assert.
 */

export const dynamic = "force-dynamic";

/** Stripe retries on anything that isn't a 2xx, so what we return matters. */
function ok(detail: string) {
  return Response.json({ received: true, detail });
}

export async function POST(request: Request) {
  if (!stripeConfigured()) {
    // Not an error worth retrying: this deployment has no Stripe at all.
    return Response.json({ error: "stripe not configured" }, { status: 503 });
  }

  const rawBody = await request.text();

  try {
    verifyWebhook({
      rawBody,
      signatureHeader: request.headers.get("stripe-signature"),
    });
  } catch (e) {
    // 400, not 401: a bad signature is a malformed request, and Stripe treats
    // 4xx as "stop retrying". Deliberately says nothing about WHY — a precise
    // reason is a hint to whoever is probing.
    if (e instanceof SignatureError) {
      return Response.json({ error: "bad signature" }, { status: 400 });
    }
    throw e;
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "bad payload" }, { status: 400 });
  }

  const completed = readCheckoutCompleted(event);
  // Every other event type is fine and uninteresting. 200 so Stripe stops.
  if (!completed) return ok("not an event we act on");
  if (!completed.fundingId || !completed.paymentIntentId) {
    return ok("no funding reference on the session");
  }

  const funding = await prisma.funding.findUnique({
    where: { id: completed.fundingId },
    select: {
      id: true,
      status: true,
      amountCents: true,
      creatorFeeBps: true,
      brandFeeBps: true,
      currency: true,
      paymentIntentId: true,
    },
  });
  if (!funding) return ok("no such funding");

  // Already done. Stripe retries a webhook it didn't hear a 200 for, and the
  // second delivery must not look like a second payment.
  if (funding.status !== "AWAITING") {
    return ok(`already ${funding.status.toLowerCase()}`);
  }

  // The one place the payload is checked rather than trusted. A session that
  // settled for less than the deal, or in another currency, does NOT clear
  // the creator to work: it is left AWAITING with the discrepancy written
  // down, for a human to look at. Silently accepting a short payment would
  // mean a creator making content for money that isn't there, which is the
  // single thing this design exists to prevent.
  //
  // What Stripe reports is the CHARGED total — the deal plus the brand's share
  // of the fee, which is what the two Checkout line items add up to. The row
  // stores the deal, so the comparison has to be against the computed charge,
  // from the rates snapshotted on this row rather than today's config.
  // Comparing against amountCents instead would reject every correct payment
  // and leave the whole money loop stuck at AWAITING, with no creator ever
  // cleared to work and nothing in the logs but "amount does not match".
  const owed = dealSplit(
    funding.amountCents,
    funding.creatorFeeBps,
    funding.brandFeeBps,
  ).chargedCents;
  if (
    completed.amountCents !== owed ||
    (completed.currency ?? funding.currency) !== funding.currency
  ) {
    await prisma.funding.update({
      where: { id: funding.id },
      data: {
        note: `Stripe reported ${completed.amountCents} ${completed.currency} against ${owed} ${funding.currency} owed (${funding.amountCents} deal + brand fee). Left unfunded for a human to read.`,
      },
    });
    return ok("amount does not match the funding");
  }

  // Scoped on the status as well as the id, so two deliveries racing each
  // other cannot both win: the second updates nothing.
  const claimed = await prisma.funding.updateMany({
    where: { id: funding.id, status: "AWAITING" },
    data: {
      status: "FUNDED",
      paymentIntentId: completed.paymentIntentId,
      fundedAt: new Date(),
    },
  });

  return ok(claimed.count === 1 ? "funded" : "already claimed");
}
