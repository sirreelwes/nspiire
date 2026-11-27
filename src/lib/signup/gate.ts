import { createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { prisma, hasDatabase } from "@/lib/prisma";

/**
 * The sign-up gate — what stands between /brand/apply and a form-spam bot.
 *
 * Registration is public and must stay that way: the gate on this product is
 * membership, not registration, and what a brand types into "who are you
 * looking for" is the most valuable thing on the page while the roster is
 * small. It says which creators to go and recruit.
 *
 * That only holds while the answers come from people. Every BrandAccount row
 * in production arrived from a bot — pronounceable fake names on free mail,
 * and one company name that was a tracking URL — so the demand signal read as
 * eight brands and meant nothing. Worse now that a brand account can write an
 * open call: calls from non-ACTIVE accounts wait for review, so the blast
 * radius is contained, but the review queue is what fills with junk.
 *
 * So: four cheap checks and a durable counter, no vendor, no key, no wall.
 * A real brand sees none of this; every one of them is invisible on the page.
 *
 *   1. A signed stamp proving the form was actually served by us.
 *   2. The clock that stamp carries — nobody fills this form in two seconds.
 *   3. A honeypot field no person can see.
 *   4. A company name is a name, not a link.
 *   5. A per-IP ceiling, counted in Postgres.
 *
 * What is deliberately NOT here, and why:
 *
 * Email verification is the strongest defence available and it is missing
 * because this app cannot send mail. There is no transport anywhere in it —
 * a creator invite is a token an operator copies out of the console by hand.
 * A verification link that cannot be sent is a locked door for a real brand,
 * so this waits on a mail vendor rather than shipping half of it.
 *
 * A captcha is a last resort for the same reason in reverse: it needs a vendor
 * and a key to stop a class of bot that items 1–3 already stop, and it charges
 * every real brand a puzzle to do it.
 */

/* ------------------------------------------------------------------ naming */

/**
 * The hidden field. A person never sees it, so a value in it is a machine
 * filling every input it can find by name.
 *
 * Named like something a form might plausibly carry rather than "honeypot":
 * the point is that a bot cannot tell it apart from the real fields. It must
 * not be a name browsers autofill, or a password manager would fill it in for
 * a real brand and lock them out of their own sign-up.
 */
export const HONEYPOT_FIELD = "referralCode";

/** The signed stamp, written into the form when the page renders. */
export const STAMP_FIELD = "formStamp";

/* --------------------------------------------------------------- the clock */

/**
 * Four seconds. A brand reading five labels and typing a twelve-character
 * password takes far longer; a bot POSTs the instant it has the action id.
 *
 * Set low on purpose. The cost of getting this wrong is asymmetric — a bot
 * caught by the honeypot instead costs nothing, a real brand told "no" costs
 * the signal this whole page exists to collect.
 */
const MIN_FILL_MS = 4_000;

/**
 * Six hours. A stamp older than this is a tab left open overnight or a
 * replayed capture; either way the person should get a fresh form rather than
 * a refusal, which is why `stale` and `missing` read the same to the caller.
 */
const MAX_FILL_MS = 6 * 60 * 60 * 1000;

/* ------------------------------------------------------------ the ceiling */

/** How far back the per-IP count looks. */
const WINDOW_MS = 60 * 60 * 1000;

/**
 * Three sign-ups an hour from one address.
 *
 * A real brand signs up once. Two people at the same company behind one office
 * NAT is the honest case this has to leave room for, and three does. Blocked
 * attempts count toward it as well as created accounts, so a bot grinding the
 * honeypot locks itself out faster than a person ever could.
 */
const MAX_PER_WINDOW = 3;

/**
 * Attempts are kept a week, not just the hour they are counted in.
 *
 * The hour is the ceiling; the week is the evidence. Without it there is no
 * way to answer "is this still happening" except by watching the accounts
 * table fill up again, which is how the first eight rows got in.
 */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/* ------------------------------------------------------------------ crypto */

function secret(): string {
  // The same chain as lib/auth/{brand,creator}.ts. Not the same payload: a
  // stamp signs "signup:<timestamp>", so no session cookie can be replayed as
  // a stamp and no stamp can be replayed as a session.
  return (
    process.env.NSPIIRE_SESSION_SECRET ||
    process.env.NSPIIRE_OPERATOR_PASSWORD ||
    ""
  );
}

function sign(issuedAt: number): string {
  return createHmac("sha256", secret())
    .update(`signup:${issuedAt}`)
    .digest("hex");
}

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/**
 * The stamp a rendered form carries: when it was served, and our word on it.
 *
 * Next's own docs are blunt that only rendering a form on a page is not a
 * boundary, "because requests can be sent without going through the UI" — and
 * that action ids rotate at most every fourteen days, so a scraped id keeps
 * working. This is that render-time fact made checkable: the timestamp is
 * public and the signature is not forgeable, so a POST straight at the action
 * id arrives with nothing to show.
 *
 * `retry` backdates the stamp. A person who got "use at least 12 characters"
 * back has already spent the time on the form, and the re-rendered page would
 * otherwise hand them a brand-new clock and refuse the fix they make in three
 * seconds. The hole in that is real and worth stating: a bot that appends
 * `?error=` to its GET gets a pre-aged stamp and walks past the clock. It
 * still had to fetch the page to get a stamp at all, which is the half of this
 * that matters, and the honeypot and the ceiling do not care how old it is.
 */
export function issueFormStamp(retry = false): string {
  const issuedAt = Date.now() - (retry ? MIN_FILL_MS : 0);
  return `${issuedAt}.${sign(issuedAt)}`;
}

type StampVerdict = "ok" | "bad" | "fast";

function readStamp(raw: unknown): StampVerdict {
  // No secret means no signature worth checking. Rather than refuse every
  // sign-up, fall through to the other four checks: a deployment with no
  // signing secret already issues sessions nobody can use, so it is a broken
  // deployment, not a hardened one, and locking the front door of a site that
  // cannot log anyone in is not a security win.
  if (!secret()) return "ok";

  if (typeof raw !== "string" || !raw) return "bad";
  const [rawIssued, mac] = raw.split(".");
  if (!rawIssued || !mac) return "bad";
  const issuedAt = Number(rawIssued);
  if (!Number.isFinite(issuedAt)) return "bad";
  if (!equal(mac, sign(issuedAt))) return "bad";

  const age = Date.now() - issuedAt;
  // A stamp from the future is a forged timestamp with a valid signature,
  // which cannot happen, or a clock skew — either way it is not a fill time.
  if (age < 0 || age > MAX_FILL_MS) return "bad";
  if (age < MIN_FILL_MS) return "fast";
  return "ok";
}

/* ------------------------------------------------------- the name is a name */

/**
 * A company name that is a link.
 *
 * One of the eight rows had a tracking URL in the company field, which is link
 * spam using the console as a billboard: it costs nothing to post and the
 * operator reads it. A company name is never a URL — there is a website field
 * two lines down for that.
 *
 * Scheme and `www.` only, never a bare dot-something. Booking.com is a real
 * company and this must not have an opinion about it.
 */
function readsAsLink(value: string): boolean {
  return /https?:\/\/|www\./i.test(value);
}

/* ---------------------------------------------------------------- the IP */

/**
 * The address this request came from, as an HMAC rather than an address.
 *
 * Hashed because the ceiling needs to recognise a repeat, not to know who it
 * is. Storing raw IPs would make this table a log of everyone who ever looked
 * at the sign-up page, for a feature that works just as well without it.
 */
async function ipHash(): Promise<string | null> {
  const h = await headers();
  const raw =
    h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip")?.trim();
  if (!raw) return null;
  return createHmac("sha256", secret()).update(`ip:${raw}`).digest("hex");
}

/* ------------------------------------------------------------------ verdict */

/**
 * Why an attempt was turned away. Stored on the attempt row, so the week of
 * history says which defence is doing the work and whether the shape of the
 * traffic has changed.
 */
export type SignupOutcome =
  | "ok"
  | "honeypot"
  | "no-stamp"
  | "too-fast"
  | "link-in-name"
  | "throttled";

export type GateVerdict = "ok" | "blocked" | "throttled";

/**
 * Record one attempt. Fire-and-forget: the counter is a defence, not the
 * product, and a write that fails must not be what stops a brand signing up.
 */
async function record(outcome: SignupOutcome, hash: string | null) {
  if (!hasDatabase || !hash) return;
  try {
    await prisma.signupAttempt.create({ data: { ipHash: hash, outcome } });
  } catch {
    // Swallowed on purpose — see above.
  }
}

/**
 * Has this address had its three for the hour?
 *
 * In Postgres because the alternative does not work here. An in-memory counter
 * on Vercel counts per lambda instance, so the real limit is three times
 * however many instances the traffic spins up — the operator gate says as much
 * about its own login. Postgres is already in the request path, and this is
 * one indexed count.
 */
async function overLimit(hash: string | null): Promise<boolean> {
  if (!hasDatabase || !hash) return false;
  try {
    const recent = await prisma.signupAttempt.count({
      where: { ipHash: hash, createdAt: { gt: new Date(Date.now() - WINDOW_MS) } },
    });
    return recent >= MAX_PER_WINDOW;
  } catch {
    // A counter that cannot be read must not close the door. Failing open here
    // is the deliberate choice: the other four checks do not touch the
    // database, so a Postgres wobble costs one defence, not the sign-up page.
    return false;
  }
}

/** Drop attempts past the week. Cheap on the (ipHash, createdAt) index. */
async function prune() {
  if (!hasDatabase) return;
  try {
    await prisma.signupAttempt.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - KEEP_MS) } },
    });
  } catch {
    // Housekeeping. Nothing downstream depends on it having run.
  }
}

/**
 * Run the gate over a submitted sign-up form.
 *
 * Call this FIRST, before validating anything a person could get wrong. Two
 * reasons, in this order: a bot should not reach a uniqueness query, and a
 * brand who fumbles their password must not spend one of their three attempts
 * on it — a validation failure is not an attempt, so it is not recorded here.
 *
 * Returns "blocked" for everything a machine does. The caller must not tell
 * them apart on the page: one message for every refusal, the same rule
 * brandSignIn() follows, because naming the check that caught them is a free
 * lesson in which field to leave alone next time.
 */
export async function checkSignupGate(form: FormData): Promise<GateVerdict> {
  const hash = await ipHash();

  const honeypot = form.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") {
    await record("honeypot", hash);
    return "blocked";
  }

  const stamp = readStamp(form.get(STAMP_FIELD));
  if (stamp !== "ok") {
    await record(stamp === "fast" ? "too-fast" : "no-stamp", hash);
    return "blocked";
  }

  // "name" is the creator form's version of the same field: a person's name,
  // and the same tell when it is a tracking URL instead.
  const named = ["companyName", "contactName", "name"].some((key) => {
    const v = form.get(key);
    return typeof v === "string" && readsAsLink(v);
  });
  if (named) {
    await record("link-in-name", hash);
    return "blocked";
  }

  if (await overLimit(hash)) {
    await record("throttled", hash);
    return "throttled";
  }

  return "ok";
}

/**
 * An account was created. Counted toward the hour, which is what makes the
 * ceiling a ceiling on sign-ups rather than only on refusals.
 */
export async function recordSignup(): Promise<void> {
  const hash = await ipHash();
  await record("ok", hash);
  await prune();
}
