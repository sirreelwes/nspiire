import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The only file in this product that talks to Stripe.
 *
 * Endpoints and parameters against the Stripe REST API (2026-11). No SDK: the
 * surface used here is six calls, and a thin explicit client keeps the exact
 * shape of each money-moving request readable in one screen — which is worth
 * more here than anywhere else in the codebase.
 *
 *   POST /v1/accounts                 create the creator's Express account
 *   POST /v1/account_links            the hosted onboarding URL
 *   GET  /v1/accounts/:id             read payouts_enabled back
 *   POST /v1/customers                the brand, so a card can be kept on file
 *   POST /v1/checkout/sessions        the brand funds a deal (hosted page)
 *   POST /v1/transfers                release to the creator
 *   POST /v1/refunds                  return to the brand
 *
 * The shape is "separate charges and transfers": the brand's payment settles
 * into the platform's Stripe balance, and a later transfer moves the creator's
 * net into their own connected account. Between those two events the money is
 * at STRIPE. Nspiire never takes custody of it, never sees a card number and
 * never sees a bank account — which is the whole reason this design is
 * available to a product that is not a licensed money transmitter.
 *
 * Whether a marketplace collecting on a payee's behalf needs its own licence is
 * a real legal question, usually answered by the agent-of-payee exemption and
 * varying by state. It is not answered by this file and it is not answered by
 * me. Nothing here should take live money until a lawyer has said so.
 *
 * Fails CLOSED. With no key configured every call throws before any state
 * changes, so a half-configured deployment cannot half-move money.
 */

const API = "https://api.stripe.com";

/** Stripe's own API version, pinned so a Stripe-side change is a deliberate upgrade. */
const API_VERSION = "2026-11-17";

export class StripeNotConfiguredError extends Error {
  constructor() {
    super(
      "Stripe isn't configured on this deployment, so no money can move. " +
        "Record it off-platform instead, or set STRIPE_SECRET_KEY.",
    );
  }
}

export class StripeError extends Error {
  // Written out as fields rather than constructor parameter properties, which
  // read better but are the one piece of TypeScript syntax Node cannot strip —
  // and this module's tests run straight through `node --test`, with no build
  // step between the code that moves money and the code that checks it.
  readonly code?: string;
  readonly status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function key(): string {
  const k = process.env.STRIPE_SECRET_KEY?.trim();
  if (!k) throw new StripeNotConfiguredError();
  return k;
}

/** True when this deployment could actually move money. */
export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

/** True when the configured key is a test-mode key. Shown in the console. */
export function stripeTestMode(): boolean {
  return (process.env.STRIPE_SECRET_KEY?.trim() ?? "").startsWith("sk_test_");
}

/**
 * Flatten a nested object into Stripe's bracket form encoding:
 * `{ a: { b: 1 } }` -> `a[b]=1`. Nulls and undefineds are dropped rather than
 * sent as the strings "null"/"undefined", which Stripe would store verbatim.
 */
/**
 * Exported for its own tests. The nested-array case below is what builds
 * `line_items[0][price_data][unit_amount]`, and getting that wrong means a
 * brand is charged the wrong amount or nothing at all — worth proving rather
 * than reading.
 */
export function encode(
  params: Record<string, unknown>,
  prefix = "",
  out = new URLSearchParams(),
): URLSearchParams {
  for (const [k, v] of Object.entries(params)) {
    if (v == null) continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object" && !Array.isArray(v)) {
      encode(v as Record<string, unknown>, name, out);
    } else if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item == null) return;
        if (typeof item === "object") {
          encode(item as Record<string, unknown>, `${name}[${i}]`, out);
        } else {
          out.append(`${name}[${i}]`, String(item));
        }
      });
    } else {
      out.append(name, String(v));
    }
  }
  return out;
}

/**
 * One request.
 *
 * `idempotencyKey` is required on every write and is not optional by
 * accident: a retried transfer without one pays a creator twice, and a
 * retried charge bills a brand twice. Callers derive it from the funding row
 * so the same logical action always carries the same key.
 */
async function call<T>(
  method: "GET" | "POST",
  path: string,
  params?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key()}`,
    "Stripe-Version": API_VERSION,
  };
  let url = `${API}${path}`;
  let body: string | undefined;

  if (method === "POST") {
    if (!idempotencyKey) {
      throw new StripeError("Refusing a Stripe write with no idempotency key.");
    }
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    headers["Idempotency-Key"] = idempotencyKey;
    body = encode(params ?? {}).toString();
  } else if (params) {
    url += `?${encode(params).toString()}`;
  }

  const res = await fetch(url, { method, headers, body, cache: "no-store" });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new StripeError(
      `Stripe returned something that isn't JSON (HTTP ${res.status}).`,
      undefined,
      res.status,
    );
  }
  if (!res.ok) {
    const err = (json as { error?: { message?: string; code?: string } }).error;
    throw new StripeError(
      err?.message ?? `Stripe rejected the request (HTTP ${res.status}).`,
      err?.code,
      res.status,
    );
  }
  return json as T;
}

/* ------------------------------------------------------- the creator's side */

/**
 * An Express account for a creator.
 *
 * `transfers` is the only capability requested. Not `card_payments`: the
 * creator is never the merchant here, they are the payee, and asking for a
 * capability they do not need would put them through underwriting they do not
 * need either.
 *
 * Stripe runs the identity and bank checks. That is also the "is this a real
 * person" test the roster always needed, done by someone equipped to do it.
 */
export async function createConnectedAccount(input: {
  creatorId: string;
  email: string;
  country?: string;
}): Promise<string> {
  const account = await call<{ id: string }>(
    "POST",
    "/v1/accounts",
    {
      type: "express",
      country: input.country ?? "US",
      email: input.email,
      capabilities: { transfers: { requested: true } },
      business_type: "individual",
      metadata: { nspiire_creator_id: input.creatorId },
    },
    `acct:${input.creatorId}`,
  );
  return account.id;
}

/**
 * A single-use onboarding URL. Short-lived by Stripe's design, so it is
 * generated per click and never stored.
 */
export async function accountLink(input: {
  accountId: string;
  refreshUrl: string;
  returnUrl: string;
}): Promise<string> {
  const link = await call<{ url: string }>(
    "POST",
    "/v1/account_links",
    {
      account: input.accountId,
      refresh_url: input.refreshUrl,
      return_url: input.returnUrl,
      type: "account_onboarding",
    },
    // Deliberately unique: a reused key would hand back a spent link.
    `link:${input.accountId}:${Date.now()}`,
  );
  return link.url;
}

/**
 * Stripe's own answer to "can this account receive money yet".
 *
 * Never inferred from the account existing. An Express account can sit
 * half-onboarded for weeks, and discovering that at release time means a
 * creator watching a payout fail on the day they expected it.
 */
export async function readAccount(accountId: string): Promise<{
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}> {
  const a = await call<{
    payouts_enabled?: boolean;
    details_submitted?: boolean;
  }>("GET", `/v1/accounts/${encodeURIComponent(accountId)}`);
  return {
    payoutsEnabled: Boolean(a.payouts_enabled),
    detailsSubmitted: Boolean(a.details_submitted),
  };
}

/* --------------------------------------------------------- the brand's side */

export async function createCustomer(input: {
  brandAccountId: string;
  email: string;
  companyName: string;
}): Promise<string> {
  const customer = await call<{ id: string }>(
    "POST",
    "/v1/customers",
    {
      email: input.email,
      name: input.companyName,
      metadata: { nspiire_brand_account_id: input.brandAccountId },
    },
    `cus:${input.brandAccountId}`,
  );
  return customer.id;
}

/**
 * The hosted page where a brand funds a deal.
 *
 * Hosted rather than an embedded form on purpose: the card never touches
 * Nspiire's origin, which keeps PCI scope at SAQ-A and keeps a whole class of
 * incident out of this codebase.
 *
 * No `transfer_data` and no `on_behalf_of`: this charge settles into the
 * platform balance and the creator is paid by a separate transfer once the
 * post is verified. A destination charge would pay them the moment the brand
 * paid, which is the sequencing this design exists to prevent.
 */
export async function fundingCheckout(input: {
  fundingId: string;
  dealId: string;
  /** The agreed placement price. */
  dealCents: number;
  /** Nspiire's fee to the brand, shown as its own line. Zero omits the line. */
  brandFeeCents: number;
  currency: string;
  customerId: string | null;
  customerEmail: string;
  productName: string;
  feeName: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string }> {
  const currency = input.currency.toLowerCase();
  // Two lines, not one total. The brand-side complaint about every comparable
  // marketplace is a surprise line on a bill, so the fee is named and priced
  // separately on Stripe's own page — the last screen before they pay, and the
  // receipt they keep afterwards.
  const lineItems: Array<Record<string, unknown>> = [
    {
      quantity: 1,
      price_data: {
        currency,
        unit_amount: input.dealCents,
        product_data: { name: input.productName },
      },
    },
  ];
  if (input.brandFeeCents > 0) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency,
        unit_amount: input.brandFeeCents,
        product_data: { name: input.feeName },
      },
    });
  }

  const session = await call<{ id: string; url: string }>(
    "POST",
    "/v1/checkout/sessions",
    {
      mode: "payment",
      customer: input.customerId,
      customer_email: input.customerId ? null : input.customerEmail,
      // ACH as well as cards: a $5,000 placement on a card is an interchange
      // bill nobody needs, and ACH cannot be charged back on a whim.
      payment_method_types: ["card", "us_bank_account"],
      line_items: lineItems,
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.fundingId,
      payment_intent_data: {
        // Groups the charge with the transfer that later pays it out, so the
        // two halves of one deal are one thing in the Stripe dashboard.
        transfer_group: `deal:${input.dealId}`,
        metadata: { nspiire_funding_id: input.fundingId },
      },
      metadata: { nspiire_funding_id: input.fundingId, nspiire_deal_id: input.dealId },
    },
    `checkout:${input.fundingId}`,
  );
  return { url: session.url, sessionId: session.id };
}

/* ------------------------------------------------------------- moving money */

/**
 * Release the creator's net into their own account.
 *
 * The idempotency key is the funding id and nothing else — no timestamp, no
 * attempt counter. A double-click, a retried action and a replayed request all
 * carry the same key, so Stripe returns the first transfer instead of making a
 * second one. This is the single most important line in the file.
 */
export async function transferToCreator(input: {
  fundingId: string;
  dealId: string;
  accountId: string;
  amountCents: number;
  currency: string;
}): Promise<string> {
  const transfer = await call<{ id: string }>(
    "POST",
    "/v1/transfers",
    {
      amount: input.amountCents,
      currency: input.currency.toLowerCase(),
      destination: input.accountId,
      transfer_group: `deal:${input.dealId}`,
      metadata: { nspiire_funding_id: input.fundingId },
    },
    `transfer:${input.fundingId}`,
  );
  return transfer.id;
}

/**
 * Return money to the brand — all of it, or the remainder after a kill fee.
 *
 * Keyed on the funding plus the amount, because a full return and a partial
 * return on the same funding are different actions, and a partial that is
 * later completed must not collide with the one that came before it.
 */
export async function refundBrand(input: {
  fundingId: string;
  paymentIntentId: string;
  amountCents: number;
  reason?: string;
}): Promise<string> {
  const refund = await call<{ id: string }>(
    "POST",
    "/v1/refunds",
    {
      payment_intent: input.paymentIntentId,
      amount: input.amountCents,
      metadata: {
        nspiire_funding_id: input.fundingId,
        nspiire_reason: input.reason ?? "",
      },
    },
    `refund:${input.fundingId}:${input.amountCents}`,
  );
  return refund.id;
}

/* ---------------------------------------------------------------- webhooks */

/** Stripe's default replay window. */
const TOLERANCE_SECONDS = 300;

export class SignatureError extends Error {}

/**
 * Verify a `Stripe-Signature` header against the raw body.
 *
 * This is the lock on the one route in this product that an unauthenticated
 * stranger can POST to, and that route marks money as received. Without this
 * check anyone who knows the URL could tell Nspiire a deal was funded and a
 * creator would be cleared to work for a brand that paid nothing.
 *
 * Done by hand rather than with an SDK, so what is actually checked is on the
 * page:
 *   - the signed payload is `${timestamp}.${rawBody}`, verbatim and unparsed
 *   - HMAC-SHA256 under the endpoint secret
 *   - compared with timingSafeEqual, never ===
 *   - any one of the v1 signatures may match, since Stripe sends several
 *     during a secret roll
 *   - timestamps outside five minutes are refused, which is what stops a
 *     captured-and-replayed webhook
 */
export function verifyWebhook(input: {
  rawBody: string;
  signatureHeader: string | null;
  secret?: string;
  now?: Date;
  toleranceSeconds?: number;
}): void {
  const secret = (input.secret ?? process.env.STRIPE_WEBHOOK_SECRET ?? "").trim();
  if (!secret) throw new SignatureError("No webhook secret is configured.");
  if (!input.signatureHeader) throw new SignatureError("No signature header.");

  let timestamp: string | null = null;
  const candidates: string[] = [];
  for (const part of input.signatureHeader.split(",")) {
    const [k, v] = part.split("=", 2);
    if (!k || !v) continue;
    if (k.trim() === "t") timestamp = v.trim();
    if (k.trim() === "v1") candidates.push(v.trim());
  }
  if (!timestamp || candidates.length === 0) {
    throw new SignatureError("Malformed signature header.");
  }

  const sent = Number(timestamp);
  if (!Number.isFinite(sent)) throw new SignatureError("Bad signature timestamp.");
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  const tolerance = input.toleranceSeconds ?? TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - sent) > tolerance) {
    throw new SignatureError("Signature timestamp is outside the tolerance.");
  }

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${input.rawBody}`, "utf8")
    .digest("hex");
  const want = Buffer.from(expected, "utf8");

  const matched = candidates.some((c) => {
    const got = Buffer.from(c, "utf8");
    return got.length === want.length && timingSafeEqual(got, want);
  });
  if (!matched) throw new SignatureError("Signature does not match.");
}

export type CheckoutCompleted = {
  fundingId: string | null;
  paymentIntentId: string | null;
  amountCents: number | null;
  currency: string | null;
};

/**
 * Pull what matters out of a `checkout.session.completed` event.
 *
 * Returns the ids only. What they MEAN is decided by the caller against its
 * own database row, never by trusting the amount in the payload: a webhook
 * body is an assertion from outside, and the funding row is the record.
 */
export function readCheckoutCompleted(event: unknown): CheckoutCompleted | null {
  const e = event as {
    type?: string;
    data?: { object?: Record<string, unknown> };
  };
  if (e?.type !== "checkout.session.completed") return null;
  const o = e.data?.object ?? {};
  const pi = o.payment_intent;
  return {
    fundingId:
      typeof o.client_reference_id === "string" ? o.client_reference_id : null,
    paymentIntentId: typeof pi === "string" ? pi : null,
    amountCents: typeof o.amount_total === "number" ? o.amount_total : null,
    currency: typeof o.currency === "string" ? o.currency.toUpperCase() : null,
  };
}
