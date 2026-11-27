import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import {
  SignatureError,
  encode,
  readCheckoutCompleted,
  stripeConfigured,
  stripeTestMode,
  verifyWebhook,
} from "./stripe.ts";

/**
 * The Stripe client, in the parts that can be checked without Stripe.
 *
 * Nothing here makes a network call. What it covers is the two pieces of this
 * module where a mistake is silent and expensive:
 *
 *   - `encode`, which builds the body of every money-moving request. Get the
 *     nested-array form wrong and a brand is charged the wrong amount, or
 *     nothing at all, and the request still looks fine.
 *   - `verifyWebhook`, which is the lock on the only route an unauthenticated
 *     stranger can POST to that marks money as received. Without it, anyone who
 *     knows the URL could tell Nspiire a deal was funded and a creator would be
 *     cleared to work for a brand that paid nothing.
 *
 * The six functions that actually call Stripe are exercised by hand against
 * test mode — see stripe-runbook.md.
 */

/* ------------------------------------------- encode: Stripe's bracket form */

test("encode: flat params", () => {
  assert.equal(
    encode({ amount: 500, currency: "usd" }).toString(),
    "amount=500&currency=usd",
  );
});

test("encode: nested objects become bracketed paths", () => {
  assert.equal(
    decodeURIComponent(
      encode({ capabilities: { transfers: { requested: true } } }).toString(),
    ),
    "capabilities[transfers][requested]=true",
  );
});

test("encode: arrays of scalars are indexed", () => {
  assert.equal(
    decodeURIComponent(
      encode({ payment_method_types: ["card", "us_bank_account"] }).toString(),
    ),
    "payment_method_types[0]=card&payment_method_types[1]=us_bank_account",
  );
});

test("encode: an array of objects — the line item that sets the charge", () => {
  // This is the shape that decides what a brand is actually billed.
  assert.equal(
    decodeURIComponent(
      encode({
        line_items: [
          { quantity: 1, price_data: { currency: "usd", unit_amount: 40_000 } },
        ],
      }).toString(),
    ),
    "line_items[0][quantity]=1&line_items[0][price_data][currency]=usd" +
      "&line_items[0][price_data][unit_amount]=40000",
  );
});

test("encode: nulls are dropped, not sent as the string 'null'", () => {
  // Stripe would store "null" verbatim. `customer` is null whenever a brand is
  // paying before a customer record exists.
  assert.equal(
    encode({ customer: null, customer_email: "a@b.c" }).toString(),
    "customer_email=a%40b.c",
  );
});

test("encode: zero and false are kept, since both are meaningful", () => {
  assert.equal(encode({ amount: 0 }).toString(), "amount=0");
  assert.equal(encode({ live: false }).toString(), "live=false");
});

/* -------------------------------------------------------- the webhook lock */

const SECRET = "whsec_test_abc123";
const BODY = JSON.stringify({
  type: "checkout.session.completed",
  data: { object: { client_reference_id: "fund_1" } },
});
const NOW = new Date("2026-11-27T12:00:00Z");
const TS = Math.floor(NOW.getTime() / 1000);

const sign = (body: string, t: number, secret: string) =>
  createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex");

const header = (body = BODY, t = TS, secret = SECRET) =>
  `t=${t},v1=${sign(body, t, secret)}`;

test("verifyWebhook: a genuine signature is accepted", () => {
  verifyWebhook({
    rawBody: BODY,
    signatureHeader: header(),
    secret: SECRET,
    now: NOW,
  });
});

test("verifyWebhook: the wrong secret is refused", () => {
  assert.throws(
    () =>
      verifyWebhook({
        rawBody: BODY,
        signatureHeader: header(),
        secret: "whsec_other",
        now: NOW,
      }),
    SignatureError,
  );
});

test("verifyWebhook: a tampered body is refused", () => {
  // Changing which funding the event refers to is the attack this stops: it
  // would mark someone else's deal paid.
  assert.throws(
    () =>
      verifyWebhook({
        rawBody: BODY.replace("fund_1", "fund_2"),
        signatureHeader: header(),
        secret: SECRET,
        now: NOW,
      }),
    SignatureError,
  );
});

test("verifyWebhook: a replay past the tolerance is refused", () => {
  // A captured webhook, re-sent later. Valid signature, stale timestamp.
  assert.throws(
    () =>
      verifyWebhook({
        rawBody: BODY,
        signatureHeader: header(),
        secret: SECRET,
        now: new Date(NOW.getTime() + 301_000),
      }),
    SignatureError,
  );
});

test("verifyWebhook: a timestamp from the future is refused too", () => {
  // The window is absolute, not one-sided — a forged future timestamp must not
  // buy an attacker an indefinitely valid request.
  assert.throws(
    () =>
      verifyWebhook({
        rawBody: BODY,
        signatureHeader: header(),
        secret: SECRET,
        now: new Date(NOW.getTime() - 301_000),
      }),
    SignatureError,
  );
});

test("verifyWebhook: just inside the window is still accepted", () => {
  verifyWebhook({
    rawBody: BODY,
    signatureHeader: header(),
    secret: SECRET,
    now: new Date(NOW.getTime() + 299_000),
  });
});

test("verifyWebhook: during a secret roll, any matching v1 is enough", () => {
  // Stripe sends several signatures while a secret is being rotated. Reading
  // only the first would drop events mid-roll — which, on this route, means a
  // paid deal that never clears its creator to work.
  verifyWebhook({
    rawBody: BODY,
    signatureHeader:
      `t=${TS},v1=${sign(BODY, TS, "whsec_old")},v1=${sign(BODY, TS, SECRET)}`,
    secret: SECRET,
    now: NOW,
  });
});

test("verifyWebhook: a missing or malformed header is refused", () => {
  for (const signatureHeader of [
    null,
    "garbage",
    `t=${TS}`, // a timestamp but no signature
    `t=${TS},v1=`, // an empty signature value
    `v1=${sign(BODY, TS, SECRET)}`, // a signature but no timestamp
  ]) {
    assert.throws(
      () => verifyWebhook({ rawBody: BODY, signatureHeader, secret: SECRET, now: NOW }),
      SignatureError,
      String(signatureHeader),
    );
  }
});

test("verifyWebhook: with no secret configured, nothing verifies", () => {
  // Fails closed. A deployment that forgot the secret rejects every event
  // rather than accepting every event.
  assert.throws(
    () =>
      verifyWebhook({
        rawBody: BODY,
        signatureHeader: header(),
        secret: "",
        now: NOW,
      }),
    SignatureError,
  );
});

/* ------------------------------------------------- reading the event */

test("readCheckoutCompleted: pulls the ids and normalises the currency", () => {
  assert.deepEqual(
    readCheckoutCompleted({
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: "fund_1",
          payment_intent: "pi_1",
          amount_total: 40_000,
          currency: "usd",
        },
      },
    }),
    {
      fundingId: "fund_1",
      paymentIntentId: "pi_1",
      amountCents: 40_000,
      currency: "USD",
    },
  );
});

test("readCheckoutCompleted: other event types are not ours", () => {
  assert.equal(
    readCheckoutCompleted({ type: "charge.succeeded", data: { object: {} } }),
    null,
  );
  assert.equal(readCheckoutCompleted(null), null);
  assert.equal(readCheckoutCompleted({}), null);
});

test("readCheckoutCompleted: an expanded payment_intent is not read as an id", () => {
  // Stripe can send the object rather than the string depending on expansion.
  // Coercing it would write "[object Object]" into paymentIntentId and make
  // the refund path unusable later.
  assert.deepEqual(
    readCheckoutCompleted({
      type: "checkout.session.completed",
      data: { object: { client_reference_id: "f", payment_intent: { id: "pi_1" } } },
    }),
    { fundingId: "f", paymentIntentId: null, amountCents: null, currency: null },
  );
});

/* -------------------------------------------------- configuration, closed */

test("stripeConfigured / stripeTestMode: read the key, and a blank key is no key", () => {
  const original = process.env.STRIPE_SECRET_KEY;
  try {
    delete process.env.STRIPE_SECRET_KEY;
    assert.equal(stripeConfigured(), false);

    process.env.STRIPE_SECRET_KEY = "   ";
    assert.equal(stripeConfigured(), false);

    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    assert.equal(stripeConfigured(), true);
    assert.equal(stripeTestMode(), true);

    process.env.STRIPE_SECRET_KEY = "sk_live_x";
    assert.equal(stripeTestMode(), false);
  } finally {
    if (original === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = original;
  }
});
