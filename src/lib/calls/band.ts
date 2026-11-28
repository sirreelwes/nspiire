import type { Platform } from "@/lib/creators/onboarding";

/**
 * What a call pays — the integers, with no formatting and no database.
 *
 * Split out of ./match.ts when pay stopped being one number per call. A
 * campaign can now price each platform separately and a creator who clears
 * more than one can answer on both, which makes this file arithmetic over
 * somebody's money: the figure a brand is committed to and the figure a
 * creator is told they will be paid both come out of here.
 *
 * Runtime-dependency-free on purpose, the same bargain lib/creators/standing.ts
 * makes and for a sharper reason — ./band.test.ts runs the real thing straight
 * through `node --test` with no build step, and money math that cannot be
 * tested without a bundler does not get tested.
 *
 * Which is also why the platform keys are checked against a local map rather
 * than through asPlatform() in standing.ts. That one is canonical; this is the
 * same check written where it costs no import, and `Record<Platform, true>`
 * means a ninth platform fails the typecheck here rather than quietly failing
 * to price.
 */

/** Per POST, in cents. Equal ends are a flat rate, not a range. */
export type PayBand = { minCents: number; maxCents: number };

/** What a call pays on each platform it prices. Absent is NOT zero. */
export type PayByPlatform = Partial<Record<Platform, PayBand>>;

/**
 * $1,000,000 a post. Not a judgement about what work is worth — a bound so a
 * brand who leans on the zero key writes a big number rather than one that
 * stops being an integer.
 */
export const MAX_POST_CENTS = 100_000_000;

const PLATFORMS: Record<Platform, true> = {
  TIKTOK: true,
  INSTAGRAM: true,
  YOUTUBE: true,
  X: true,
  TWITCH: true,
  SNAPCHAT: true,
  FACEBOOK: true,
  OTHER: true,
};

/**
 * Display order, and the order a roll-up is summed in so two cards never
 * disagree about which post came first. TikTok and Instagram lead because
 * they are the two the product is about; the rest follow alphabetically
 * rather than in enum order, which is arbitrary.
 */
const ORDER: Platform[] = [
  "TIKTOK",
  "INSTAGRAM",
  "YOUTUBE",
  "FACEBOOK",
  "OTHER",
  "SNAPCHAT",
  "TWITCH",
  "X",
];

function rank(platform: Platform): number {
  const i = ORDER.indexOf(platform);
  return i === -1 ? ORDER.length : i;
}

/** Narrow an untrusted key — a form field, a column written last year. */
function asPlatformKey(value: string): Platform | null {
  const upper = value.trim().toUpperCase();
  return upper in PLATFORMS ? (upper as Platform) : null;
}

function clean(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.min(Math.round(value), MAX_POST_CENTS);
}

/**
 * Two typed-in numbers into a band.
 *
 * One number means a flat rate, because a brand who fills in one box has said
 * a price, not half of something. Reversed ends are swapped rather than
 * rejected: a brand who types the bigger number first has still told us the
 * band, and refusing their call over the order of two fields would be this
 * app being pedantic with somebody else's money.
 */
export function normalizeBand(
  min: number | null | undefined,
  max: number | null | undefined,
): PayBand | null {
  const lo = clean(min);
  const hi = clean(max);
  if (lo == null && hi == null) return null;
  const a = lo ?? (hi as number);
  const b = hi ?? (lo as number);
  return a <= b ? { minCents: a, maxCents: b } : { minCents: b, maxCents: a };
}

/**
 * The call-wide band as stored. Read through the same normaliser that wrote
 * it, so a row from before the cap — or one an operator edited by hand — still
 * reads as a band rather than throwing the feed off.
 */
export function payBand(call: {
  payMinCents: number | null;
  payMaxCents: number | null;
}): PayBand | null {
  return normalizeBand(call.payMinCents, call.payMaxCents);
}

/**
 * Call.payByPlatform, read back.
 *
 * Anything unreadable is dropped rather than guessed at, platform by
 * platform: a key nobody recognises, a band that isn't two numbers, a figure
 * that isn't finite. The cost of being wrong here is a price on a poster, so
 * a row that got mangled prices nothing and falls back to the call-wide band
 * instead of inventing a number.
 */
export function parsePayByPlatform(value: unknown): PayByPlatform {
  const out: PayByPlatform = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const platform = asPlatformKey(key);
    if (!platform) continue;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const { minCents, maxCents } = raw as Record<string, unknown>;
    const band = normalizeBand(
      typeof minCents === "number" ? minCents : null,
      typeof maxCents === "number" ? maxCents : null,
    );
    if (band) out[platform] = band;
  }
  return out;
}

/** The platforms this call prices separately, in display order. */
export function pricedPlatforms(pay: PayByPlatform): Platform[] {
  return (Object.keys(pay) as Platform[])
    .filter((p) => pay[p] != null)
    .sort((a, b) => rank(a) - rank(b));
}

/**
 * What one post on one platform pays.
 *
 * The call-wide band is the fallback and not an override: a campaign that
 * priced TikTok and said nothing about Instagram still pays its own headline
 * rate for an Instagram post. Null all the way down means the brand didn't
 * say, which is "ask me" rather than "nothing" — see ./match.ts.
 */
export function bandFor(
  pay: PayByPlatform,
  platform: Platform,
  callWide: PayBand | null,
): PayBand | null {
  return pay[platform] ?? callWide;
}

/**
 * One price for several posts: the bands added up.
 *
 * This is the roll-up a creator who clears two platforms is answering on, and
 * adding is the only honest reading — pay is per POST, so two platforms are
 * two posts and two posts are two fees. It is NOT a bulk discount and it is
 * NOT a bonus for being on both; nothing here invents a figure the brand did
 * not already publish for each platform it named.
 *
 * A platform the brand never priced contributes the call-wide band, which is
 * why selecting it twice over cannot be cheaper than selecting it once.
 *
 * Null when none of the chosen platforms has a price at all — a call that
 * doesn't say what it pays rolls up to nothing to show, not to zero.
 */
export function rollUp(bands: (PayBand | null)[]): PayBand | null {
  const real = bands.filter((b): b is PayBand => b != null);
  if (real.length === 0) return null;
  return {
    minCents: real.reduce((sum, b) => sum + b.minCents, 0),
    maxCents: real.reduce((sum, b) => sum + b.maxCents, 0),
  };
}

/**
 * What a creator answering on these platforms is being offered, all in.
 *
 * The platforms are de-duplicated and put in display order first, so the same
 * selection always sums the same way however the checkboxes were ticked.
 */
export function payForPlatforms(
  pay: PayByPlatform,
  callWide: PayBand | null,
  platforms: Platform[],
): PayBand | null {
  const chosen = [...new Set(platforms)].sort((a, b) => rank(a) - rank(b));
  if (chosen.length === 0) return callWide;
  return rollUp(chosen.map((p) => bandFor(pay, p, callWide)));
}

/** Display order, for a list of platforms from anywhere. */
export function inDisplayOrder(platforms: Platform[]): Platform[] {
  return [...new Set(platforms)].sort((a, b) => rank(a) - rank(b));
}
