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
 * TikTok sits five times higher than Instagram deliberately. The numbers are
 * not interchangeable between platforms — follows on TikTok are cheap and mean
 * less, so 5,000 there and 1,000 on Instagram are roughly the same amount of
 * audience to a brand buying one post.
 *
 * The other six hold Instagram's line rather than no line at all: an ungated
 * platform in a dropdown is this whole thing with a door next to it. Set them
 * properly when there is a reason to — every surface and the default on every
 * call reads this map, so the copy and the check move together.
 */
export const FOLLOWER_FLOORS: Record<Platform, number> = {
  TIKTOK: 5_000,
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
 * A missing count is NOT a pass. Self-reported numbers are checked again once
 * a creator is in, so this is deliberately the generous check — it refuses the
 * blank and the obviously-too-small, not the rounded.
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
 */
export function freeByReach(socials: Audience[]): boolean {
  return socials.some((s) => meetsFollowerFloor(s.platform, s.followerCount));
}

/**
 * The strongest account they have, for copy that wants to name a number.
 * Null when nothing has a number.
 */
export function bestAccount(socials: Audience[]): Audience | null {
  let best: Audience | null = null;
  for (const s of socials) {
    if (s.followerCount == null) continue;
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
 *   PRO   5,000 on TikTok or 1,000 on Instagram. Free, everything Paid gets,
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
/** $1bn followers. A bound, so a brand leaning on the zero key still writes
 *  an integer. Same reasoning as MAX_POST_CENTS in lib/calls/match.ts. */
const MAX_FOLLOWERS = 1_000_000_000;

export interface CallRequirements {
  minFollowers: Partial<Record<Platform, number>>;
}

/** The default on every call: the house line, on the two platforms it names. */
export const HOUSE_REQUIREMENTS: CallRequirements = {
  minFollowers: {
    TIKTOK: FOLLOWER_FLOORS.TIKTOK,
    INSTAGRAM: FOLLOWER_FLOORS.INSTAGRAM,
  },
};

/**
 * A brand's typed-in minimum, cleaned: digits only, rounded, capped, and null
 * for anything that isn't a number above zero.
 *
 * Null is the real answer for a blank box and it means "don't ask about this
 * platform" — NOT "ask for zero". Writing a 0 into the map would make the
 * platform a requirement that everything clears, which reads the same on the
 * card and is not what an empty field said.
 */
export function asFollowerMinimum(raw: string | number | null | undefined): number | null {
  const n =
    typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/[^0-9]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(Math.round(n), MAX_FOLLOWERS);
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
    minFollowers[platform] = Math.min(Math.round(n), MAX_FOLLOWERS);
  }
  return { minFollowers };
}

/** Nothing written on the call means the house line, not "anyone". */
export function effectiveRequirements(value: unknown): CallRequirements {
  const parsed = parseRequirements(value);
  return Object.keys(parsed.minFollowers).length === 0
    ? HOUSE_REQUIREMENTS
    : parsed;
}

export interface Shortfall {
  platform: Platform;
  need: number;
  /** What they have there, or null when they have no account there at all. */
  have: number | null;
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
  if (asked.length === 0) return [];

  const out: Shortfall[] = [];
  for (const [platform, need] of asked) {
    const mine = socials.filter((s) => s.platform === platform);
    const have = mine.reduce<number | null>(
      (max, s) =>
        s.followerCount == null
          ? max
          : max == null
            ? s.followerCount
            : Math.max(max, s.followerCount),
      null,
    );
    if (clears(have, need)) return [];
    out.push({ platform, need, have });
  }
  return out;
}

export function meetsRequirements(
  requirements: CallRequirements,
  socials: Audience[],
): boolean {
  return shortfalls(requirements, socials).length === 0;
}

/** "5,000 on TikTok or 1,000 on Instagram" — what a call is asking for. */
export function requirementsLine(requirements: CallRequirements): string {
  const parts = (
    Object.entries(requirements.minFollowers) as [Platform, number][]
  )
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([platform, need]) => `${count(need)} on ${LABELS[platform]}`);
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

/** "Nspiire is free with 5,000 on TikTok or 1,000 on Instagram." */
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
