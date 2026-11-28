/**
 * Is the handle on this row the account that actually authorized?
 *
 * The question the product never asked. A creator types "@wine.blind" at
 * signup and a row appears saying they are @wine.blind; a brand later funds a
 * deal on the strength of that row. Between those two moments nothing consults
 * TikTok, so the row is worth exactly as much as the typing was.
 *
 * What makes an answer possible is a field this codebase has been fetching and
 * throwing away since August: `profile_deep_link`, under the
 * `user.info.profile` scope, already requested in client.ts and already parsed
 * onto TikTokUser. It is a URL to the profile of the account whose token we
 * just exchanged, and it carries the @username — the one thing the Display
 * API's display_name is not.
 *
 * Everything here is a pure function over strings so that the rule can be
 * tested without a network or a database, and so that the one place money
 * reads it (accountIsProven) is a line anybody can check by eye.
 */

// Imported with the extension, and relatively, for the reason tsconfig.json
// gives: these functions are checked by `node --test` with no build step in
// between, and the alias is a bundler fiction Node does not share. Safe
// because lib/content/posted.ts has no runtime imports of its own — the same
// bargain lib/money/funding.ts and lib/calls/band.ts keep.
import { normalizeHandle } from "../content/posted.ts";

/**
 * The @username out of a TikTok profile link, or null.
 *
 * Shapes seen in the wild: https://www.tiktok.com/@name,
 * https://m.tiktok.com/@name/ and the same with a query string. The parse is
 * the path segment beginning with "@" rather than "the first segment", because
 * a locale prefix (/en/@name) would otherwise read as the handle.
 *
 * Returns null rather than guessing when there is no @ segment at all. A
 * profile link without one is a shape nobody here has seen, and inventing a
 * handle from it would manufacture the exact fact this module exists to
 * establish. Null means "no answer", and every caller treats that as "not
 * proven" rather than as "mismatch" — the difference between the scope being
 * absent and the creator being wrong.
 */
export function handleFromProfileLink(link: string | null | undefined): string | null {
  if (!link) return null;

  let path: string;
  try {
    const url = new URL(link.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (host !== "tiktok.com" && !host.endsWith(".tiktok.com")) return null;
    path = url.pathname;
  } catch {
    return null;
  }

  const at = path
    .split("/")
    .filter(Boolean)
    .find((part) => part.startsWith("@"));
  if (!at) return null;

  const handle = normalizeHandle(at);
  // TikTok usernames are letters, digits, underscore and period. Anything else
  // in that segment means this is not a username and must not be stored as one.
  return /^[a-z0-9._]{1,100}$/.test(handle) ? handle : null;
}

export type HandleProof =
  /** The platform's @username matches what the row claims. */
  | { outcome: "proven"; handle: string }
  /** The platform named a different account than the row claims. Not an
   *  error to retry — it is the finding. */
  | { outcome: "mismatch"; claimed: string; actual: string }
  /** No readable @username came back: the scope was refused, the field was
   *  empty, or the link was a shape we do not parse. Nothing is learned, and
   *  nothing is asserted. */
  | { outcome: "unreadable" };

/**
 * Compare one claim against one profile link.
 *
 * Case and a leading @ are not differences — "@Wine.Blind" and "wine.blind"
 * are the same account, and treating them as a mismatch would flag honest
 * creators as impostors on the first day.
 */
export function proveHandle(input: {
  claimed: string | null | undefined;
  profileDeepLink: string | null | undefined;
}): HandleProof {
  const actual = handleFromProfileLink(input.profileDeepLink);
  if (!actual) return { outcome: "unreadable" };

  const claimed = input.claimed ? normalizeHandle(input.claimed) : "";
  if (!claimed) return { outcome: "proven", handle: actual };

  return claimed === actual
    ? { outcome: "proven", handle: actual }
    : { outcome: "mismatch", claimed, actual };
}

/**
 * The money's question: has the platform confirmed this row?
 *
 * Both halves are required, and the second is the one that matters. A row can
 * carry a perfectly valid token and still be a lie: an impostor who claims
 * @realcreator and then connects their own small account gets verifiedAt set,
 * because they really did authorize something. What they cannot get is
 * verifiedHandle equal to the handle they claimed.
 *
 * So "proven" is not "connected". It is "connected, AND the account that
 * connected is the account this row says it is".
 */
export function accountIsProven(account: {
  handle: string;
  verifiedAt: Date | null;
  verifiedHandle: string | null;
}): boolean {
  if (!account.verifiedAt || !account.verifiedHandle) return false;
  return normalizeHandle(account.verifiedHandle) === normalizeHandle(account.handle);
}

/**
 * May this creator be paid at all?
 *
 * Two ways through, never one. `proven` is the platform's answer and is the
 * one to want. `vouched` is an operator's, and exists because only TikTok is
 * connected: without it this gate would strand every Instagram-only creator
 * with work a brand has already accepted, which is not caution.
 *
 * The caller is given both booleans rather than a verdict, because every
 * surface that acts on this has to be able to say WHICH of the two let the
 * money out.
 */
export function creatorIdentity(creator: {
  identityVouchedAt: Date | null;
  socials: { handle: string; verifiedAt: Date | null; verifiedHandle: string | null }[];
}): { proven: boolean; vouched: boolean } {
  return {
    proven: creator.socials.some(accountIsProven),
    vouched: Boolean(creator.identityVouchedAt),
  };
}

/** The shape every surface needs to decide whether to believe a handle. */
export interface ProvableAccount {
  handle: string;
  verifiedAt: Date | null;
  verifiedHandle: string | null;
}

/**
 * The creator's accounts, proven ones first.
 *
 * Every surface in this app renders `socials[0]`, which was harmless while a
 * creator had one row. They can now have two — the handle they claimed and the
 * account that actually authorized, when those turned out to differ — so the
 * order decides which one a brand is shown. Proven first, always.
 *
 * A stable sort on one boolean, so accounts that are alike keep the order the
 * query gave them.
 */
export function provenFirst<T extends ProvableAccount>(socials: T[]): T[] {
  return [...socials].sort((a, b) => Number(accountIsProven(b)) - Number(accountIsProven(a)));
}
