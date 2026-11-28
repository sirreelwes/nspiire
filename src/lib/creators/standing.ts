import type { Platform } from "@/lib/creators/onboarding";

/**
 * Where a creator stands — what their audience buys them, and what it doesn't.
 *
 * Two different decisions come off one set of numbers, and keeping them in one
 * file is the point: the line that makes the product free is the same line a
 * call asks for by default, so they cannot drift into saying different things.
 *
 *   1. MEMBERSHIP. Anyone can join on Free and browse the public calls. Paid
 *      ($9.99) opens the full brief. Clear the house line on any platform and
 *      the account is Pro — everything, and free. See Tier.
 *   2. ANSWERING A CALL. Seeing a campaign and being able to raise a hand on
 *      it are different things. Each call carries the audience it is looking
 *      for, defaulting to the house line, and a member who falls short of
 *      THAT call reads it but cannot put themselves in front of the brand.
 *
 * Not named "floor": in this codebase a floor is money — the rate nobody
 * negotiates a creator below, guardrails.floorRatesCents. This file is about
 * audience, and one word for two unrelated numbers is how a wrong comparison
 * gets written.
 *
 * Runtime-dependency-free on purpose. The only import is a type, which Node
 * erases, so ./standing.test.ts can run the real thing straight through `node
 * --test` with no build step — the same bargain lib/money/funding.ts makes,
 * and for the same reason: this decides who gets in and who gets to earn.
 */

/**
 * The house line, per platform.
 *
 * TikTok sits ten times higher than Instagram deliberately. The numbers are
 * not interchangeable between platforms — follows on TikTok are cheap and mean
 * less, so 10,000 there and 1,000 on Instagram are roughly the same amount of
 * audience to a brand buying one post.
 *
 * The other six hold Instagram's line rather than no line at all: an ungated
 * platform in a dropdown is this whole thing with a door next to it. Set them
 * properly when there is a reason to — every surface and the default on every
 * call reads this map, so the copy and the check move together.
 */
export const FOLLOWER_FLOORS: Record<Platform, number> = {
  TIKTOK: 10_000,
  INSTAGRAM: 1_000,
  YOUTUBE: 1_000,
  X: 1_000,
  TWITCH: 1_000,
  SNAPCHAT: 1_000,
  FACEBOOK: 1_000,
  OTHER: 1_000,
};

/**
 * Platform labels, local so this module imports nothing at runtime. The
 * canonical map is PLATFORM_LABELS in ./onboarding.ts; Record<Platform, …>
 * means a new platform fails the typecheck here rather than printing an enum
 * name at somebody.
 */
const LABELS: Record<Platform, string> = {
  TIKTOK: "TikTok",
  INSTAGRAM: "Instagram",
  YOUTUBE: "YouTube",
  X: "X",
  TWITCH: "Twitch",
  SNAPCHAT: "Snapchat",
  FACEBOOK: "Facebook",
  OTHER: "somewhere else",
};

/** The two platforms the copy names. Eight would read as a table. */
const HEADLINE_PLATFORMS: Platform[] = ["TIKTOK", "INSTAGRAM"];

/** $9.99 a month — the Paid tier, for a creator under the line who wants the
 *  full brief. */
export const MEMBERSHIP_PRICE_CENTS = 999;

/**
 * Is there anywhere for a creator to pay online?
 *
 * False until subscriptions are wired to Stripe. It no longer decides who gets
 * in — everyone gets in, on Free at least — only whether the upgrade button is
 * a checkout or a "write to us and we'll set you up by hand". Paid is granted
 * by writing Creator.membershipPaidUntil, which an operator can do today.
 */
export const BILLING_OPEN = false;

/** Where to write to be set up on Paid while there is no checkout. */
export const MEMBERSHIP_CONTACT = "wes@vermardesign.com";

/** One social account, as little of it as this file needs. */
export interface Audience {
  platform: Platform;
  followerCount: number | null;
  /**
   * Mean views over the recent posts this account was last sampled on, or
   * null where nothing has been sampled. NOT lifetime, and never derived
   * from followerCount — see deriveMetrics() in ./metrics.ts.
   */
  avgViews?: number | null;
  /**
   * Whether these figures came from the platform itself.
   *
   * False is the state every creator signs up in: they typed a number into a
   * form and nothing has checked it. The gates below credit a synced figure
   * and nothing else, so this is not a badge — it decides whether the number
   * counts at all.
   *
   * Required, not optional, on purpose. A caller that forgets to read
   * SocialAccount.metrics would otherwise hand a self-report to a gate and
   * look right doing it; audienceOf() in ./metrics.ts is the one place that
   * answers this, and the compiler makes everybody else go through it.
   */
  synced: boolean;
}

function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** "$9.99" — one definition, so no surface invents its own. */
export function membershipPrice(): string {
  const cents = MEMBERSHIP_PRICE_CENTS;
  return cents % 100 === 0
    ? `$${count(cents / 100)}`
    : `$${(cents / 100).toFixed(2)}`;
}

export function platformLabel(platform: Platform): string {
  return LABELS[platform];
}

/** Narrow an untrusted string — a form field, a query param — to a Platform. */
export function asPlatform(value: string | null | undefined): Platform | null {
  if (!value) return null;
  const upper = value.toUpperCase();
  return upper in FOLLOWER_FLOORS ? (upper as Platform) : null;
}

export function followerFloor(platform: Platform): number {
  return FOLLOWER_FLOORS[platform];
}

/**
 * Does one account clear a given line?
 *
 * A missing count is NOT a pass. This is the arithmetic and nothing else:
 * whether the number is one Nspiire can stand behind is the caller's question,
 * and every caller here answers it the same way — a synced row or nothing.
 */
export function clears(followers: number | null | undefined, need: number): boolean {
  if (followers == null || !Number.isFinite(followers)) return false;
  return followers >= need;
}

export function meetsFollowerFloor(
  platform: Platform,
  followers: number | null | undefined,
): boolean {
  return clears(followers, FOLLOWER_FLOORS[platform]);
}

/* -------------------------------------------------------------- the account */

/**
 * Does any one of this creator's accounts clear the house line for where it
 * lives? That is what makes an account Pro.
 *
 * ANY, not all. A creator with 80,000 on TikTok and no Instagram at all has
 * the audience this product exists to sell; demanding both would price out the
 * single-platform creator who is the most common case on either one.
 *
 * Synced accounts only. This line is the one number a creator could hand
 * themselves — typing 80,000 into the signup form would be a free membership
 * for as long as nobody looked — so it is the one number that has to come
 * from the platform. A self-report is not refused here, it simply is not an
 * answer to this question yet; freeByUncheckedReach() below is how the copy
 * says so without calling anybody a liar.
 */
export function freeByReach(socials: Audience[]): boolean {
  return socials.some(
    (s) => s.synced && meetsFollowerFloor(s.platform, s.followerCount),
  );
}

/**
 * Would they be over the line if their own numbers were checked?
 *
 * True only when nothing synced clears it and something unsynced would. The
 * state this exists for is a creator looking at a page that says they are
 * under the line with a figure above it printed right there — the honest
 * reading is "connect the account", not "grow", and a surface cannot say that
 * without being told which of the two it is looking at.
 */
export function freeByUncheckedReach(socials: Audience[]): boolean {
  if (freeByReach(socials)) return false;
  return socials.some(
    (s) => !s.synced && meetsFollowerFloor(s.platform, s.followerCount),
  );
}

/**
 * The strongest account they have, for copy that wants to name a number.
 * Null when nothing clears anything.
 *
 * Synced accounts only, because both places this is read put the number in a
 * sentence that justifies something — "free, and you have 80,000 on TikTok".
 * A figure nobody checked cannot be the reason for anything, and quoting one
 * back to a creator as the grounds for their own free membership is how they
 * find out later that it never counted.
 */
export function bestAccount(socials: Audience[]): Audience | null {
  let best: Audience | null = null;
  for (const s of socials) {
    if (!s.synced || s.followerCount == null) continue;
    if (best == null || s.followerCount > (best.followerCount ?? 0)) best = s;
  }
  return best;
}

/**
 * The three memberships.
 *
 *   FREE  Anyone. Browses the public campaign calls — what each pays, what
 *         audience it needs, and the headline of the brief.
 *   PAID  $9.99 a month, for a creator under the line. The full brief on every
 *         call they can see, and a raised hand on any call whose audience
 *         requirement they meet.
 *   PRO   10,000 on TikTok or 1,000 on Instagram. Free, everything Paid gets,
 *         and the calls brands limit to qualified creators.
 *
 * The qualified-only calls are not a tier perk as such: a call limited to
 * qualified creators is shown to whoever meets THAT call's requirement (see
 * canSeeCall). With the house default on the call, that is exactly Pro.
 */
export type Tier = "FREE" | "PAID" | "PRO";

/**
 * Which membership this creator is on today.
 *
 * Reach is checked first and wins: a creator who grew past the line while
 * subscribed is Pro from that moment, and should never be charged for an
 * audience they built. Nothing cancels their subscription for them — that is
 * theirs to do, and silently cancelling somebody's billing is not a thing this
 * app should do behind their back.
 *
 * Derived on every request, never stored: a cached "Pro" is wrong for the week
 * after somebody grows, and that week is the one where being told you are on
 * Free is worst.
 */
export function tierOf(
  creator: { membershipPaidUntil: Date | null },
  socials: Audience[],
  now: Date = new Date(),
): Tier {
  if (freeByReach(socials)) return "PRO";
  const until = creator.membershipPaidUntil;
  if (until != null && until.getTime() > now.getTime()) return "PAID";
  return "FREE";
}

export const TIER_LABELS: Record<Tier, string> = {
  FREE: "Free",
  PAID: "Paid",
  PRO: "Pro",
};

/**
 * Does this membership see the whole brief — deliverables, lookbook, song,
 * dates, spots? Free (and a visitor with no account, null) sees the headline,
 * the pay and the requirement.
 */
export function seesFullBrief(tier: Tier | null): boolean {
  return tier === "PAID" || tier === "PRO";
}

/* --------------------------------------------------------- what a call wants */

/**
 * The audience a call is looking for — Call.requirements.
 *
 * Per platform, and read as ANY rather than ALL for the same reason
 * freeByReach() is: a brand typing 5,000 TikTok and 1,000 Instagram into a
 * call is describing either kind of creator it would take, not demanding both
 * accounts from one person.
 *
 * A map rather than two columns because the shape has to survive a brand that
 * only cares about YouTube, and because the next thing a brand asks for will
 * not be a follower count.
 */
/** A billion of anything — followers or views. A bound, so a brand leaning on
 *  the zero key still writes an integer. Same reasoning as MAX_POST_CENTS. */
const MAX_AUDIENCE = 1_000_000_000;

export interface CallRequirements {
  minFollowers: Partial<Record<Platform, number>>;
  /**
   * The other way in: mean views on any one of the creator's accounts.
   *
   * Here because a follower count stopped being a measure of reach. An
   * account with 255 followers and 9,500 views a post delivers more to a
   * brand than plenty of 5,000-follower ones, and a followers-only bar reads
   * it as too small to talk to anybody — which is the account this misjudges
   * worst, not an edge case.
   *
   * Deliberately NOT keyed by platform, where the follower bars are. A brand
   * that cares which platform says so with those; this one is the brand
   * saying "I want posts that land, wherever they land", and splitting it per
   * platform would make the common case three fields instead of one.
   *
   * Null means the brand didn't offer this route, which is not the same as
   * zero — see asAudienceMinimum().
   */
  minAvgViews: number | null;
}

/** The default on every call: the house line, on the two platforms it names. */
export const HOUSE_REQUIREMENTS: CallRequirements = {
  minFollowers: {
    TIKTOK: FOLLOWER_FLOORS.TIKTOK,
    INSTAGRAM: FOLLOWER_FLOORS.INSTAGRAM,
  },
  // The house line is followers only, on purpose. A views route here would
  // change who can answer every call ever written, including the ones already
  // open, and that is a pricing-shaped decision rather than a default. Brands
  // opt into it per call.
  minAvgViews: null,
};

/**
 * A brand's typed-in minimum — followers or views — cleaned: digits only,
 * rounded, capped, and null for anything that isn't a number above zero.
 *
 * Null is the real answer for a blank box and it means "don't ask for this at
 * all" — NOT "ask for zero". A 0 would make it a requirement that everything
 * clears, which reads identically on the card and is not what an empty field
 * said.
 */
export function asAudienceMinimum(raw: string | number | null | undefined): number | null {
  const n =
    typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/[^0-9]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(Math.round(n), MAX_AUDIENCE);
}

/**
 * Read the Json column. Hand-rolled rather than zod so this module keeps no
 * runtime imports; unknown keys, negatives and non-numbers are dropped rather
 * than thrown on, because a malformed row must not take a feed down.
 */
export function parseRequirements(value: unknown): CallRequirements {
  const minFollowers: Partial<Record<Platform, number>> = {};
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const mins =
    raw.minFollowers && typeof raw.minFollowers === "object"
      ? (raw.minFollowers as Record<string, unknown>)
      : {};
  for (const [key, n] of Object.entries(mins)) {
    const platform = asPlatform(key);
    if (!platform) continue;
    if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) continue;
    minFollowers[platform] = Math.min(Math.round(n), MAX_AUDIENCE);
  }
  const views = raw.minAvgViews;
  const minAvgViews =
    typeof views === "number" && Number.isFinite(views) && views > 0
      ? Math.min(Math.round(views), MAX_AUDIENCE)
      : null;
  return { minFollowers, minAvgViews };
}

/**
 * The requirements a call actually asks, once what it PRICES is accounted for.
 *
 * A brand that put a price on an Instagram post has asked for Instagram
 * creators, whatever it typed in the follower boxes — so a priced platform
 * with no bar of its own gets the house floor rather than no bar at all.
 *
 * Without this, pricing a platform you did not also type a minimum for
 * publishes a card nobody on earth can answer: qualifiedPlatforms() only ever
 * returns platforms the call asked about, so the price would sit there over a
 * button that can never be pressed.
 *
 * It only ever ADDS a bar, and only for a platform the brand priced — so a
 * call that prices nothing per platform is returned untouched, which is every
 * call written before any of this existed.
 */
export function withPricedPlatforms(
  requirements: CallRequirements,
  priced: Platform[],
): CallRequirements {
  if (priced.length === 0) return requirements;
  const minFollowers = { ...requirements.minFollowers };
  for (const platform of priced) {
    if (minFollowers[platform] == null) {
      minFollowers[platform] = FOLLOWER_FLOORS[platform];
    }
  }
  return { ...requirements, minFollowers };
}

/** Nothing written on the call means the house line, not "anyone". */
export function effectiveRequirements(value: unknown): CallRequirements {
  const parsed = parseRequirements(value);
  // A views-only call is a real answer and must NOT fall back to the house
  // line: a brand that cleared both follower boxes and typed a view count has
  // said "judge them on reach", and quietly re-adding the follower bars would
  // overrule them.
  const asked =
    Object.keys(parsed.minFollowers).length > 0 || parsed.minAvgViews != null;
  return asked ? parsed : HOUSE_REQUIREMENTS;
}

/**
 * One route in that this creator did not clear. A discriminated union because
 * the views route has no platform, and a `platform` field that was sometimes
 * meaningless is how a UI ends up printing "undefined: 9,500 of 10,000".
 *
 * "unchecked" is the kind that is not about size: they say they have enough,
 * and nothing has read that account. It is separate from "followers" because
 * the two need opposite sentences out of the UI — one says connect, the other
 * says grow — and because telling somebody with 80,000 claimed followers that
 * they are too small for a 5,000 call is the worst thing this page could say.
 */
export type Shortfall =
  | {
      kind: "followers";
      platform: Platform;
      need: number;
      /** What they have there, or null when they have no account there. */
      have: number | null;
    }
  | {
      kind: "views";
      need: number;
      /** Their best sampled average, or null if nothing was sampled. */
      have: number | null;
    }
  | {
      kind: "unchecked";
      platform: Platform;
      need: number;
      /** What they say they have there — enough to clear `need`. */
      claimed: number;
    };

/**
 * The best mean-views figure across a creator's accounts, synced rows only.
 *
 * There is no "claimed views" case to tell apart the way there is for
 * followers: no form a creator can reach asks for an average, so an unsynced
 * average is an operator's hand entry. Not crediting it reads as "nothing
 * sampled", which is what it is — nobody has read those posts.
 */
export function bestAvgViews(socials: Audience[]): number | null {
  let best: number | null = null;
  for (const s of socials) {
    const v = s.avgViews;
    if (!s.synced || v == null || !Number.isFinite(v)) continue;
    if (best == null || v > best) best = v;
  }
  return best;
}

/**
 * The best follower count on one platform — the synced rows, or all of them.
 *
 * Two reads of the same accounts, because falling short and never having been
 * read are different answers and shortfalls() has to tell a creator which one
 * it is.
 */
function bestOn(
  socials: Audience[],
  platform: Platform,
  only: "synced" | "claimed",
): number | null {
  return socials.reduce<number | null>((max, s) => {
    if (s.platform !== platform) return max;
    if (only === "synced" && !s.synced) return max;
    if (s.followerCount == null) return max;
    return max == null ? s.followerCount : Math.max(max, s.followerCount);
  }, null);
}

/**
 * Why this creator cannot answer this call — empty when they can.
 *
 * One entry per platform the call asks about and they fall short on. Since the
 * requirements are read as ANY, a non-empty list means they cleared none of
 * them, which is what makes it safe to print the whole list as the reason.
 */
export function shortfalls(
  requirements: CallRequirements,
  socials: Audience[],
): Shortfall[] {
  const asked = Object.entries(requirements.minFollowers) as [
    Platform,
    number,
  ][];
  const wantsViews = requirements.minAvgViews != null;
  if (asked.length === 0 && !wantsViews) return [];

  const out: Shortfall[] = [];
  for (const [platform, need] of asked) {
    if (clears(bestOn(socials, platform, "synced"), need)) return [];

    // Their own figure would have cleared it, so the bar is not what is in
    // the way — the account has never been read. Said as its own kind, not as
    // a shortfall, because it is not one.
    const claimed = bestOn(socials, platform, "claimed");
    if (claimed != null && clears(claimed, need)) {
      out.push({ kind: "unchecked", platform, need, claimed });
      continue;
    }

    // Short on their own numbers too, so which figure this is stops
    // mattering: report what they say they have rather than the blank a
    // synced-only read would leave, which would print as "no account on
    // file" at somebody who has one.
    out.push({ kind: "followers", platform, need, have: claimed });
  }

  // The reach route, checked last and weighing the same as the others: one
  // cleared route is enough, so getting here on views alone is a pass.
  if (requirements.minAvgViews != null) {
    const have = bestAvgViews(socials);
    if (clears(have, requirements.minAvgViews)) return [];
    out.push({
      kind: "views",
      need: requirements.minAvgViews,
      have: have == null ? null : Math.round(have),
    });
  }
  return out;
}

export function meetsRequirements(
  requirements: CallRequirements,
  socials: Audience[],
): boolean {
  return shortfalls(requirements, socials).length === 0;
}

/**
 * WHICH platforms this creator clears on this call — not merely whether they
 * clear it somewhere.
 *
 * The difference started mattering when a call could price each platform
 * separately: answering is now something a creator does ON a platform, for
 * that platform's fee, and two cleared platforms are two posts and two fees.
 * So this is the function that decides what a creator may tick, and the
 * raiseHand action re-runs it rather than trusting the form.
 *
 * Only what the call asked about. A brand that named TikTok has not offered
 * to buy an Instagram post, and a creator's other accounts are not an opening
 * the brand did not make.
 *
 * Synced rows only, like every gate in this file: the figure that unlocks a
 * paid post has to be one the platform said, not one typed into a form.
 *
 * The views route qualifies the platform of the account that cleared it. That
 * route is deliberately not keyed by platform — a brand setting it is saying
 * "posts that land, wherever they land" — but a post still has to go
 * somewhere, and the account whose views cleared the bar is the one that
 * earned it.
 *
 * Empty means they cannot answer at all, which is exactly when shortfalls()
 * has something to say. The two agree by construction: a non-empty result
 * here is a cleared route there, and the test file pins that.
 */
export function qualifiedPlatforms(
  requirements: CallRequirements,
  socials: Audience[],
): Platform[] {
  const out = new Set<Platform>();

  for (const [platform, need] of Object.entries(requirements.minFollowers) as [
    Platform,
    number,
  ][]) {
    if (clears(bestOn(socials, platform, "synced"), need)) out.add(platform);
  }

  if (requirements.minAvgViews != null) {
    for (const s of socials) {
      if (!s.synced) continue;
      if (clears(s.avgViews, requirements.minAvgViews)) out.add(s.platform);
    }
  }

  return [...out].sort((a, b) => order(a) - order(b));
}

/** "10,000 on TikTok or 1,000 on Instagram" — what a call is asking for. */
export function requirementsLine(requirements: CallRequirements): string {
  const parts = (
    Object.entries(requirements.minFollowers) as [Platform, number][]
  )
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([platform, need]) => `${count(need)} on ${LABELS[platform]}`);
  // Last in the sentence wherever it appears: it is the route that needs the
  // extra two words to make sense.
  if (requirements.minAvgViews != null) {
    parts.push(`${count(requirements.minAvgViews)} average views`);
  }
  if (parts.length === 0) return "no minimum";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} or ${parts[parts.length - 1]}`;
}

/** TikTok and Instagram first, then whatever else the brand asked about. */
function order(platform: Platform): number {
  const i = HEADLINE_PLATFORMS.indexOf(platform);
  return i === -1 ? HEADLINE_PLATFORMS.length : i;
}

/** The house line as a sentence fragment, for marketing copy. */
export const HOUSE_LINE = requirementsLine(HOUSE_REQUIREMENTS);

/** "Nspiire is free with 10,000 on TikTok or 1,000 on Instagram." */
export const FREE_WITH = `free with ${HOUSE_LINE}`;

/* ------------------------------------------------------- who sees which call */

/**
 * Who a brand lets see its call — Call.visibility.
 *
 *   PUBLIC     Anyone on the app, and anyone browsing /campaigns without an
 *              account. The default, because a call fewer people can see is a
 *              call fewer people answer.
 *   QUALIFIED  Only signed-in creators who meet this call's requirement. Not
 *              listed publicly, and not shown to anyone under it.
 */
export type CallVisibility = "PUBLIC" | "QUALIFIED";

export function asVisibility(value: unknown): CallVisibility {
  return value === "QUALIFIED" ? "QUALIFIED" : "PUBLIC";
}

/**
 * May this viewer see this call at all? `audience` is null for a visitor with
 * no account.
 */
export function canSeeCall(
  call: { visibility: unknown; requirements: unknown },
  audience: Audience[] | null,
): boolean {
  if (asVisibility(call.visibility) === "PUBLIC") return true;
  if (audience == null) return false;
  return meetsRequirements(effectiveRequirements(call.requirements), audience);
}

/**
 * May this creator raise a hand on this call?
 *
 * Two things, both required: a membership that sees the whole brief (nobody
 * should put themselves forward for work whose deliverables they haven't
 * read), and the audience this call asks for. Paying buys the first and never
 * the second.
 */
export function canAnswer(
  tier: Tier,
  requirements: CallRequirements,
  audience: Audience[],
): boolean {
  return seesFullBrief(tier) && meetsRequirements(requirements, audience);
}
