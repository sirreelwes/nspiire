// With the extension, like the tests do it, so this module resolves under
// `node --test`'s type stripping as well as through the bundler — fit.test.ts
// imports it and would otherwise fail on this line rather than on anything it
// is checking. Safe for the same reason tsconfig gives: noEmit is on.
import { byProminence, type Ranked } from "./prominence.ts";

/**
 * What orders the feed.
 *
 * The old answer was looksRelevant() — lowercase the call, split the creator's
 * niche on non-letters, ask whether any word over three characters appears. It
 * is honest about being shallow and it is wrong in the ordinary case: a beauty
 * creator never sees a call looking for skincare, because the two words share
 * no letters. That is the whole argument for judging fit with a model instead.
 *
 * Everything here is pure, and the model call is behind the agent layer
 * (lib/agents/casting.ts) with its answers stored on CallFit. This module is
 * the part that can be reasoned about and tested: how a score becomes an
 * order, when a stored score has gone stale, and what a typed keyword matches.
 *
 * Nothing here hides a call. A low score sorts under a high one and that is
 * the entire consequence — the same deal looksRelevant() had.
 */

/* ------------------------------------------------------------------ bands */

/**
 * How well a call fits, in three steps rather than two decimal places.
 *
 * A raw 0–1 sort would let the difference between 0.62 and 0.59 decide what a
 * creator sees first, which is a difference no model is reliable to and no
 * creator can perceive. Banding spends the score where it is trustworthy — is
 * this clearly theirs, might it be, probably not — and hands everything inside
 * a band to byProminence(), so what it pays breaks the tie. That also keeps
 * the feed from reshuffling under them when a re-score moves a number by a
 * hundredth.
 */
export type FitBand = 0 | 1 | 2;

/** Reserved for a call a creator should open. */
export const STRONG = 0.66;
/** Under this, a model has said no — in a band of its own, not hidden. */
export const FAIR = 0.34;

/**
 * The band for one call.
 *
 * `wordMatch` is looksRelevant()'s answer, and it is the fallback for a pair
 * nothing has judged yet — the first load of a new call, or a feed on an
 * environment with no API key. It can reach the middle band and never the top:
 * a word appearing in two strings is not a judgement, and the top band is what
 * puts a call first and wears the mark.
 */
export function fitBand(
  fit: { score: number } | null,
  wordMatch: boolean,
): FitBand {
  if (fit == null) return wordMatch ? 1 : 0;
  if (fit.score >= STRONG) return 2;
  if (fit.score >= FAIR) return 1;
  return 0;
}

export interface Fitted {
  band: FitBand;
  call: Ranked;
}

/** Best fit first, then what it pays. For You, in one comparator. */
export function byFit(a: Fitted, b: Fitted): number {
  return b.band - a.band || byProminence(a.call, b.call);
}

/** Newest first — the toggle's other position. See the feed's own comment. */
export function byNewest(a: { call: Ranked }, b: { call: Ranked }): number {
  return b.call.createdAt.getTime() - a.call.createdAt.getTime();
}

/* ------------------------------------------------------------------ basis */

/**
 * What a judgement was made about, as one short string.
 *
 * A stored fit is read only while this still matches. Without it, a creator
 * who rewrites their niche keeps a feed ordered for who they used to be, and a
 * brand who rewrites a call keeps a score for the call they first posted —
 * both silently, which is the worst version of being wrong.
 *
 * It is a hash rather than the text itself because the text is a few hundred
 * characters per pair and this column exists only to be compared.
 */
export function fitBasis(signals: CreatorSignals, call: CallText): string {
  return fingerprint(
    [
      (signals.niche ?? "").trim().toLowerCase(),
      (signals.makes ?? "").trim().toLowerCase(),
      [...signals.formats].map((f) => f.trim().toLowerCase()).sort().join(","),
      [...signals.audience]
        .map((a) => `${a.platform}:${sizeBand(a.followerCount)}`)
        .sort()
        .join(","),
      callText(call),
    ].join("|"),
  );
}

/** True when there is no usable judgement for this pair. */
export function isStale(
  fit: { basis: string } | null | undefined,
  basis: string,
): boolean {
  return fit == null || fit.basis !== basis;
}

/**
 * An audience size, rounded to its leading digit: 41,200 and 48,900 are both
 * "4e4", 52,000 is "5e4".
 *
 * Growth is why. A synced follower count moves every day, and a basis carrying
 * the exact figure would make every row stale every night — a model call per
 * creator per call per day, to answer the same question the same way. A band
 * changes when the size meaningfully changes, which is when the answer might.
 */
export function sizeBand(followers: number | null | undefined): string {
  if (followers == null || !Number.isFinite(followers) || followers <= 0) {
    return "none";
  }
  const decade = Math.floor(Math.log10(followers));
  return `${Math.floor(followers / 10 ** decade)}e${decade}`;
}

/** What the model is shown about the creator, and what the basis covers. */
export interface CreatorSignals {
  niche: string | null;
  /** Their own words about what they make — voiceProfile.notes. */
  makes: string | null;
  /** The formats they offer, from guardrails. */
  formats: string[];
  audience: { platform: string; followerCount: number | null }[];
}

/** The call's own words. Everything a brand typed that says what this is. */
export interface CallText {
  title: string;
  looking: string;
  format: string | null;
  deliverables: string | null;
  vibe: string | null;
}

function callText(call: CallText): string {
  return [call.title, call.looking, call.format, call.deliverables, call.vibe]
    .filter(Boolean)
    .join(" ")
    .trim()
    .toLowerCase();
}

/**
 * FNV-1a, as hex. Small, stable across processes, and not relied on for
 * secrecy — a collision here would reuse one stale score, which is the same
 * cost as the score being a little wrong.
 *
 * poster.ts has its own copy for picking a colour. Shared, one module's reason
 * to change the function would quietly re-colour every poster in the feed or
 * re-score every pair in the table, so the eight lines stay in both places.
 */
function fingerprint(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/* ---------------------------------------------------------------- keyword */

/** Longer than any search anybody types, and short enough not to be a payload. */
const MAX_QUERY = 80;
/** Past this, the terms are no longer narrowing anything. */
const MAX_TERMS = 6;

/**
 * The words a creator typed, cleaned up.
 *
 * Deliberately NOT near a model. A creator typing "swimwear" wants the word
 * swimwear, and a model between them and the word is latency and surprise —
 * they type, they wait, and what comes back is something it decided they meant.
 */
export function keywordTerms(query: string | null | undefined): string[] {
  if (!query) return [];
  return query
    .slice(0, MAX_QUERY)
    .toLowerCase()
    .split(/[^a-z0-9$£€+]+/)
    .filter((t) => t.length > 1)
    .slice(0, MAX_TERMS);
}

/** Everything a typed word is matched against. */
export interface Searchable extends CallText {
  payRange: string | null;
  postingWindow: string | null;
  brandAccount: { companyName: string };
  brief?: { artistName: string } | null;
}

/**
 * Does this call match what they typed?
 *
 * Every term must appear, as a substring: "summer swim" narrows rather than
 * widens, and "swim" finds swimwear. Matched across the brand's name and
 * everything the brand typed, because "peppermayo" is as likely a search as
 * "dress" and both are on the card.
 *
 * No stemming, no synonyms, no fuzziness. Each of those turns a search that
 * found nothing — which a creator understands and can retype — into a search
 * that found the wrong thing, which they cannot.
 */
export function matchesKeyword(call: Searchable, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const haystack = [
    callText(call),
    call.payRange,
    call.postingWindow,
    call.brandAccount.companyName,
    call.brief?.artistName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return terms.every((t) => haystack.includes(t));
}
