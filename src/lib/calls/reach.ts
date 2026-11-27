import { formatMoney } from "@/lib/deals/terms";
import { formatCount, parseMetrics } from "@/lib/creators/metrics";

/**
 * What a campaign reaches, who is in it, and what it costs.
 *
 * This is the arithmetic behind the campaign room — the one surface where a
 * brand looks at a budget, a list of creators and a projected audience in the
 * same glance and decides who to take. Everything here is deliberately
 * additive and checkable: sums, counts and comparisons on integers, no model
 * call and no scoring. A brand is about to commit money off these numbers, so
 * each one has to be traceable to a figure somebody measured.
 *
 * Three rules this file does not break:
 *
 *   1. Nothing is extrapolated. A creator with no measured posts contributes
 *      NOTHING to the projection and is counted as unmeasured instead. Turning
 *      a follower count into an estimated view count is the single easiest lie
 *      to tell here, and it would be the number the brand's spend rests on.
 *   2. Views are not people. The projection is a sum of per-post view
 *      averages, so it is said as views and never as "people reached" — the
 *      same audience overlaps across twelve creators and this cannot see that.
 *   3. Price is the brand's own. Spend is read from what the brand typed, not
 *      from any creator's rate card. See CallApplication.offerCents.
 */

/* ------------------------------------------------------------------ tiers */

/**
 * The three bands a campaign mixes.
 *
 * Follower count is the axis because it is the one figure every account has,
 * synced or hand-entered, and because it is what the tier is actually ABOUT:
 * an established creator is expensive and safe, a rising one is cheap and
 * volatile, and the point of a mixed cast is buying some of each. Reach is a
 * separate question, answered separately below — a 9k account whose posts do
 * 200k views is RISING and the breakout flag is what says so.
 *
 * The cuts are round numbers, and round numbers are an admission: there is no
 * natural boundary at 25,000 followers. They are drawn where the market draws
 * them so that the labels mean to a brand what they mean in a rate card.
 */
export type Tier = "ESTABLISHED" | "CLIMBING" | "RISING";

/** Big to small, which is the order a cast list reads in. */
export const TIERS: readonly Tier[] = ["ESTABLISHED", "CLIMBING", "RISING"];

const ESTABLISHED_FROM = 250_000;
const CLIMBING_FROM = 25_000;

/**
 * Which band this creator sits in, or null when nobody has recorded a
 * follower count. Null is kept distinct from RISING on purpose: "we don't
 * know" and "small" are different facts, and collapsing them would quietly
 * file every unmeasured account into the cheap end of the cast.
 */
export function tierOf(followers: number | null | undefined): Tier | null {
  if (followers == null || !Number.isFinite(followers) || followers < 0) {
    return null;
  }
  if (followers >= ESTABLISHED_FROM) return "ESTABLISHED";
  if (followers >= CLIMBING_FROM) return "CLIMBING";
  return "RISING";
}

export const TIER_LABEL: Record<Tier, string> = {
  ESTABLISHED: "Established",
  CLIMBING: "Climbing",
  RISING: "Rising",
};

/** The band in one phrase, for the chip under a creator's name. */
export const TIER_NOTE: Record<Tier, string> = {
  ESTABLISHED: "250K+ followers",
  CLIMBING: "25K–250K",
  RISING: "Under 25K",
};

/**
 * Is this creator's work reaching past the people who follow them?
 *
 * The honest version of "fast rising" with the data this app actually holds.
 * There is no follower history on a SocialAccount — metrics is a snapshot, so
 * growth over time cannot be computed and any "+40% this month" here would be
 * invented. What CAN be computed is the thing growth is downstream of: a post
 * doing well beyond the existing following means the platform is pushing it to
 * strangers, and strangers are what growth is made of.
 *
 * 1.5x is a threshold, not a discovery. Below it a post is mostly being shown
 * to the people who already follow; well above it the account is being
 * recommended. It needs at least three sampled posts, because one lucky video
 * is not a pattern and this flag is being used to put money on somebody.
 */
export function runningAhead(metrics: unknown): boolean {
  const m = parseMetrics(metrics);
  if (m.sampleSize < 3) return false;
  if (m.avgViews == null || m.followerCount == null) return false;
  if (m.followerCount <= 0) return false;
  return m.avgViews / m.followerCount >= 1.5;
}

/** "Views running 3.2x their following" — the flag, said with its number. */
export function runningAheadLine(metrics: unknown): string | null {
  const m = parseMetrics(metrics);
  if (!runningAhead(metrics)) return null;
  const ratio = (m.avgViews as number) / (m.followerCount as number);
  return `Views running ${ratio.toFixed(1)}x their following`;
}

/* ------------------------------------------------------------------ cast */

/** The shape every function here wants a creator in: who, and what we measured. */
export interface CastMember {
  creatorId: string;
  name: string;
  /** The first linked social account, which is what the roster shows too. */
  handle: string | null;
  followerCount: number | null;
  metrics: unknown;
  /** What the brand committed, in cents. Null when no figure is on them yet. */
  offerCents: number | null;
}

export interface TierCount {
  tier: Tier;
  count: number;
}

/** How many of each band, biggest first, zeroes included so the row is stable. */
export function mixOf(cast: CastMember[]): TierCount[] {
  return TIERS.map((tier) => ({
    tier,
    count: cast.filter((c) => tierOf(c.followerCount) === tier).length,
  }));
}

/** Creators nobody has recorded a follower count for. Said, never hidden. */
export function unplaced(cast: CastMember[]): number {
  return cast.filter((c) => tierOf(c.followerCount) == null).length;
}

/**
 * The shape of cast a campaign of this size wants: mostly rising, a spine of
 * climbing, a couple of established names.
 *
 * Roughly a sixth, a third, a half. This is advice and it is labelled as
 * advice everywhere it is shown — it is a rule of thumb about how creator
 * campaigns are usually cast (the big names buy credibility and a floor under
 * the view count, the small ones buy volume and the chance of an outlier),
 * not a conclusion from this app's own data. There is no closed-deal history
 * here yet to draw a real one from.
 *
 * Null under three spots: a one or two-creator call has no mix to get wrong,
 * and prescribing one would be arithmetic theatre.
 */
export function targetMix(spots: number | null): TierCount[] | null {
  if (spots == null || !Number.isFinite(spots) || spots < 3) return null;
  const n = Math.min(Math.floor(spots), 500);
  const established = Math.max(1, Math.round(n * 0.17));
  const climbing = Math.max(1, Math.round(n * 0.33));
  const rising = n - established - climbing;
  if (rising < 0) return null;
  return [
    { tier: "ESTABLISHED", count: established },
    { tier: "CLIMBING", count: climbing },
    { tier: "RISING", count: rising },
  ];
}

/** "Two established · four climbing · six rising" — a mix, as a sentence. */
export function mixLine(mix: TierCount[]): string {
  const parts = mix
    .filter((m) => m.count > 0)
    .map((m) => `${m.count} ${TIER_LABEL[m.tier].toLowerCase()}`);
  return parts.length === 0 ? "nobody yet" : parts.join("  ·  ");
}

/* ----------------------------------------------------------------- reach */

export interface ReachProjection {
  /** Creators in this projection. */
  cast: number;
  /** How many of them have a view average to project from. */
  measured: number;
  /** How many do not, and are therefore contributing zero. */
  unmeasured: number;
  /** Sum of per-post view averages across the measured creators. */
  views: number;
  /** Total posts those averages are over — the weight behind the number. */
  postsSampled: number;
  /** The oldest measurement in the set, so the page can say how fresh it is. */
  measuredAt: Date | null;
}

/**
 * Expected views for one post from each creator in the cast.
 *
 * A straight sum of recent per-post averages, which is the least clever thing
 * that could be done and the only one that is defensible: metrics.ts derives
 * those averages from a creator's last handful of real posts, and recent posts
 * are the best available predictor of the next one.
 *
 * What it is NOT, and what every caller has to keep saying:
 *   - not unique people. Twelve creators in one niche share an audience and
 *     nothing here can see the overlap, so this is an upper bound on people.
 *   - not a promise. A sponsored post typically underperforms an organic one,
 *     and a view average says nothing about whether this particular campaign
 *     lands.
 *   - not complete. `unmeasured` is the count it could not speak for, and the
 *     surfaces show it next to the total rather than quietly dropping it.
 */
export function projectReach(cast: CastMember[]): ReachProjection {
  let views = 0;
  let measured = 0;
  let postsSampled = 0;
  let measuredAt: Date | null = null;

  for (const member of cast) {
    const m = parseMetrics(member.metrics);
    if (m.avgViews == null || m.sampleSize < 1) continue;
    measured += 1;
    views += m.avgViews;
    postsSampled += m.sampleSize;
    if (m.fetchedAt) {
      const at = new Date(m.fetchedAt);
      if (!Number.isNaN(at.getTime()) && (!measuredAt || at < measuredAt)) {
        measuredAt = at;
      }
    }
  }

  return {
    cast: cast.length,
    measured,
    unmeasured: cast.length - measured,
    views: Math.round(views),
    postsSampled,
    measuredAt,
  };
}

/**
 * "1.2M projected views" / "No view history on either of them yet".
 *
 * The caveat is part of the phrase rather than small print below it, because
 * this is the number a brand will quote internally and it should not be
 * quotable without the hedge attached.
 */
export function reachLine(p: ReachProjection): string {
  if (p.measured === 0) return "Nothing measured yet";
  const views = `${formatCount(p.views)} projected views`;
  if (p.unmeasured === 0) return views;
  return `${views}, from ${p.measured} of ${p.cast}`;
}

/** Cost per thousand projected views, in cents. Null when either side is zero. */
export function costPerThousand(
  spentCents: number,
  views: number,
): number | null {
  if (spentCents <= 0 || views <= 0) return null;
  return Math.round(spentCents / (views / 1000));
}

/* ----------------------------------------------------------------- spend */

export interface Spend {
  /** The brand's ceiling, in cents. Null when they didn't set one. */
  budgetCents: number | null;
  /** Committed to creators already chosen. */
  committedCents: number;
  /** Chosen creators with no figure on them — committed, but not priced. */
  unpriced: number;
  /** Budget less committed. Null without a budget; negative when over. */
  leftCents: number | null;
}

/** What has actually been promised, out of what there is. */
export function spendOf(
  budgetCents: number | null,
  // Only the figure is read, so a caller that has the offers but not the
  // people -- the brand's home page, counting across calls -- can use this
  // rather than growing a second way to add money up.
  chosen: Pick<CastMember, "offerCents">[],
): Spend {
  const committedCents = chosen.reduce(
    (sum, c) => sum + (c.offerCents && c.offerCents > 0 ? c.offerCents : 0),
    0,
  );
  return {
    budgetCents,
    committedCents,
    unpriced: chosen.filter((c) => !c.offerCents || c.offerCents <= 0).length,
    leftCents: budgetCents == null ? null : budgetCents - committedCents,
  };
}

/**
 * "$7,400 left of $12,000" · "$1,200 over" · "$3,200 committed".
 *
 * A brand is allowed to go over its own budget here, and going over is shown
 * rather than prevented. Refusing the pick would be this app overruling a
 * company about its own money on the strength of a figure that company typed
 * into an optional box.
 */
export function spendLine(s: Spend): string {
  if (s.budgetCents == null) {
    return s.committedCents > 0
      ? `${formatMoney(s.committedCents)} committed`
      : "No budget set";
  }
  const left = s.leftCents as number;
  if (left < 0) {
    return `${formatMoney(-left)} over ${formatMoney(s.budgetCents)}`;
  }
  return `${formatMoney(left)} left of ${formatMoney(s.budgetCents)}`;
}

/**
 * Where in its own band this call puts a creator of this size, in cents.
 *
 * Used to prefill the offer box, so taking a creator at a sensible number is
 * one glance and one tap rather than arithmetic done ten times in a row.
 *
 * The band is read across the tiers, which is what a band MEANS: a brand that
 * published "$400–2,000 a post" and asked for twelve creators was not
 * offering $2,000 to a four-thousand-follower account, and prefilling the top
 * for everybody spends the whole budget in six picks and overpays the bottom
 * of the cast by a factor of five. Top of the band for an established name,
 * the middle for a climbing one, the bottom for a rising one.
 *
 * This stays inside the rule about invented prices. Both ends are the brand's
 * own typed numbers, the midpoint is the arithmetic mean of them, and no part
 * of it reads the creator's rate card — nothing here is Nspiire pricing the
 * creator's work, it is this company's own stated range applied to the size of
 * account in front of them. It is a starting value in an editable box, not a
 * figure printed as a fact, and never what anyone is told they are being paid.
 *
 * Capped at what is left of the budget so a suggestion never proposes an
 * overspend, and null when there is nothing sensible to offer — no band, or
 * no budget left — in which case the box starts empty and the brand types
 * their own figure.
 */
export function suggestOffer(
  call: { payMinCents: number | null; payMaxCents: number | null },
  s: Spend,
  tier: Tier | null,
): number | null {
  const band = {
    min: call.payMinCents ?? call.payMaxCents,
    max: call.payMaxCents ?? call.payMinCents,
  };
  if (band.min == null || band.max == null) return null;
  const lo = Math.min(band.min, band.max);
  const hi = Math.max(band.min, band.max);
  if (hi <= 0) return null;

  // An unknown band gets the middle. It is the reading that is least wrong in
  // both directions, and the chip beside the name already says we don't know.
  const at =
    tier === "ESTABLISHED"
      ? hi
      : tier === "RISING"
        ? lo
        : Math.round((lo + hi) / 2);

  if (s.leftCents == null) return at;
  if (s.leftCents <= 0) return null;
  return Math.min(at, s.leftCents);
}
