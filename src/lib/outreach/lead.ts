/**
 * The line the outreach page opens with.
 *
 * Same job as lib/creators/needsYou.ts and written for the same reason: the
 * page used to open with three paragraphs explaining its own methodology,
 * which is a page talking about itself rather than saying what to do. This
 * names the next brand and why it is next, and nothing else.
 *
 * Pure, so the ordering can be argued with in a test rather than in the
 * markup. No first person: the lead is the work, not a narrator.
 */

import type { Target } from "./targets.ts";

const WORDS = [
  "no", "one", "two", "three", "four", "five", "six", "seven", "eight",
  "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
  "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
] as const;

/** Small numbers read as words; past twenty, digits. */
export function words(n: number): string {
  return n >= 0 && n < WORDS.length ? WORDS[n] : String(n);
}

/**
 * Priority order.
 *
 * Tier 1 leads because those are meetings and their timing decays — a brand
 * that launched three weeks ago is not interesting in March. Everything after
 * them is ordered by paid-tier share, because that is the one number that
 * predicts whether a brand pays creators at all, and a brand that does not is
 * not worth a good email. Tier is a label on the card after that, not a
 * grouping: Dolls Kill at 21% being above The Frankie Shop at 69% was an
 * artefact of category, and category is not why anyone replies.
 */
export function inOrder(targets: readonly Target[]): readonly Target[] {
  return [...targets].sort((a, b) => {
    if (a.tier === 1 !== (b.tier === 1)) return a.tier === 1 ? -1 : 1;
    if (a.tier === 1 && b.tier === 1) return a.tier - b.tier;
    return (b.paidTierPct ?? 0) - (a.paidTierPct ?? 0);
  });
}

export type Lead = {
  /** The sentence in full type. */
  readonly lead: string;
  /** The quieter half of the same line. */
  readonly follow: string;
};

export function outreachLead(ordered: readonly Target[]): Lead {
  const first = ordered[0];
  if (!first) {
    return {
      lead: "Nothing to write today.",
      follow: "Every brand on the list has been written to.",
    };
  }

  const rest = ordered.length - 1;
  const follow =
    rest === 0
      ? "The only one left."
      : `Then ${words(rest)} more, three at a time.`;

  // A brand with no tracked programme cannot be led with a number, so it
  // carries its own reason. Jetty is the case this exists for: there is no
  // history to cite nineteen days in, and the timing is the whole argument.
  if (first.paidTierPct === undefined) {
    return {
      lead: `${first.name} first${first.headline ? ` — ${first.headline}` : ""}.`,
      follow,
    };
  }

  return {
    lead: `${first.name} first — ${first.paidTierPct}% of their creator partnerships last year were with people averaging 10,000 views a post or more.`,
    follow,
  };
}
