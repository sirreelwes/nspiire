/**
 * Which calls go at the top.
 *
 * "Most prominent" is what pays most for one post — the top of the brand's
 * band — because that is the number a creator is scrolling for, and the only
 * ranking a brand can't game except by paying more. Ties go to the call with
 * more spots (more chances to be picked), then the newest.
 *
 * A call that names no pay sorts under every call that does: it may well pay
 * more, but the feed cannot say so, and putting a blank at the top of a page
 * whose promise is "what it pays" would break the promise on the first card.
 *
 * Runtime-dependency-free, like lib/creators/standing.ts.
 */
export interface Ranked {
  payMaxCents: number | null;
  payMinCents: number | null;
  spots: number | null;
  createdAt: Date;
}

function topPay(c: Ranked): number {
  return c.payMaxCents ?? c.payMinCents ?? -1;
}

export function byProminence(a: Ranked, b: Ranked): number {
  return (
    topPay(b) - topPay(a) ||
    (b.spots ?? 0) - (a.spots ?? 0) ||
    b.createdAt.getTime() - a.createdAt.getTime()
  );
}
