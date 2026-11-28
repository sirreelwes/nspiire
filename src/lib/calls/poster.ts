import { payLine } from "@/lib/calls/match";

/**
 * The look of a call.
 *
 * A call has to read as something worth answering, and the thing that decides
 * that is the first second of looking at it. Brands have no artwork here and
 * asking them to upload a hero image would stop most of them writing a call at
 * all — so the poster is generated: a duotone wash picked from the call's own
 * id, the same one every time it renders.
 *
 * Six pairs, all of which sit beside the mark's burnt orange without competing
 * with it, and all dark enough at the far end to carry white type. The accent
 * itself is deliberately NOT in the set: it belongs to the logo and to primary
 * controls, and a feed of orange posters would spend it.
 */

export type Poster = {
  /** Top-left of the wash. */
  from: string;
  /** Bottom-right — the far end, where the type sits. */
  to: string;
  /** A tint of the same hue for light surfaces (chips, rules). */
  wash: string;
  /**
   * The colour type is set in on this wash. White for all six generated
   * washes, which are dark by construction; a brand that brought a pale
   * colour of its own brings a near-black ink with it instead, because its
   * colour is the thing worth keeping and white on it cannot be read.
   */
  ink: string;
};

const POSTERS: readonly Poster[] = [
  { from: "#d98149", to: "#6d2a11", wash: "#f6e6da", ink: "#ffffff" }, // clay
  { from: "#8a9460", to: "#2b351e", wash: "#e9ecdd", ink: "#ffffff" }, // olive
  { from: "#6a7bb0", to: "#1d2342", wash: "#e2e6f2", ink: "#ffffff" }, // indigo
  { from: "#a86a8c", to: "#38182f", wash: "#f2e3eb", ink: "#ffffff" }, // plum
  { from: "#d4ae7c", to: "#63411a", wash: "#f6ecda", ink: "#ffffff" }, // sand
  { from: "#5f9b93", to: "#133029", wash: "#dfecea", ink: "#ffffff" }, // sea
];

/** FNV-1a. Small, stable, and not a hash anything depends on for secrecy. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * The three colours a brand may bring with them, as stored on Brand.
 * Null throughout is the ordinary case — see lib/brands/palette.ts.
 */
export type BrandWash = {
  themeFrom?: string | null;
  themeTo?: string | null;
  themeWash?: string | null;
  themeInk?: string | null;
};

/** A brand's stored colour as a wash, or null if they have not got one. */
export function brandPoster(brand: BrandWash | null | undefined): Poster | null {
  if (!brand?.themeFrom || !brand.themeTo) return null;
  return {
    from: brand.themeFrom,
    to: brand.themeTo,
    wash: brand.themeWash ?? brand.themeFrom,
    // Null for any colour stored before the ink column existed, and those
    // were all dark washes carrying white.
    ink: brand.themeInk ?? "#ffffff",
  };
}

/** The same call always gets the same wash, in the feed and on its own page. */
export function posterFor(seed: string, brand?: BrandWash | null): Poster {
  // A brand that brought their own colour wears it on every call they post.
  // That costs the per-call recognition the six generated washes gave -- two
  // Peppermayo calls are now the same colour -- and buys brand recognition
  // instead, which is the trade the surface wants: a creator scrolling knows
  // whose call it is before they read the credit line. They stay told apart
  // by posterAngle(), which is still per-call, so the light falls differently
  // across each one.
  return brandPoster(brand) ?? POSTERS[hash(seed) % POSTERS.length];
}

/**
 * What the wash is derived from.
 *
 * The company plus the title, NOT the row id — so the composer can show the
 * brand the poster they are actually going to get while they are still typing
 * the headline. Seeding on the id would mean a preview that is a different
 * colour from the thing it previews, which is worse than no preview.
 */
export function posterSeed(call: {
  brandAccountId: string;
  title: string;
}): string {
  return `${call.brandAccountId}:${call.title}`;
}

/**
 * The angle, also from the seed. Two calls side by side with identical
 * gradients read as a template; a 40-degree spread is enough that they do not,
 * and not enough to look random.
 */
export function posterAngle(seed: string): number {
  return 115 + (hash(`${seed}·angle`) % 5) * 10;
}

/* --------------------------------------------------------------- copy */

/** "Closes Friday", "Closes in 9 days", "Last day" — never a date stamp. */
export function closesIn(
  closesAt: Date | null,
  now: Date = new Date(),
): string | null {
  if (!closesAt) return null;
  const days = Math.ceil((closesAt.getTime() - now.getTime()) / 86_400_000);
  if (days < 0) return "Closed";
  if (days === 0) return "Last day";
  if (days === 1) return "Closes tomorrow";
  if (days <= 6) {
    return `Closes ${closesAt.toLocaleDateString("en-US", { weekday: "long" })}`;
  }
  return `Closes in ${days} days`;
}

/** True once the window has run out, whatever the stored status says. */
export function isClosed(
  call: { status: string; closesAt: Date | null },
  now: Date = new Date(),
): boolean {
  if (call.status !== "OPEN") return true;
  return call.closesAt != null && call.closesAt.getTime() <= now.getTime();
}

/**
 * "Five spots", "Two of five spots left", "Full".
 *
 * Said as spots rather than applicants on purpose: how many other creators
 * raised a hand is the brand's business, and printing it would turn every call
 * into a popularity contest a creator can lose before applying.
 */
export function spotsLine(spots: number | null, chosen: number): string | null {
  if (spots == null || spots <= 0) return null;
  const left = Math.max(0, spots - chosen);
  if (left === 0) return "All spots taken";
  if (chosen === 0) return `${words(spots)} ${spots === 1 ? "spot" : "spots"}`;
  // Only the first word is capitalised: "Three of four spots left", not the
  // ransom note two capitalised numerals make.
  return `${words(left)} of ${words(spots).toLowerCase()} spots left`;
}

const SMALL = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

/** Small counts read as words; past ten, as digits. */
function words(n: number): string {
  return n <= 10 ? SMALL[n] : String(n);
}

/**
 * The one line under the title in the feed — format, pay and window, in the
 * order a creator decides in, with whatever is missing simply absent.
 */
export function callMeta(call: {
  format: string | null;
  payRange: string | null;
  payMinCents: number | null;
  payMaxCents: number | null;
  postingWindow: string | null;
}): string {
  return [call.format, payLine(call), call.postingWindow]
    .filter(Boolean)
    .join("  ·  ");
}

/**
 * Does this call look like it is for this creator?
 *
 * Deliberately shallow — a word match on the niche, nothing more. It only
 * decides the ORDER of the feed and whether a card carries a "for you" mark,
 * so being wrong costs a creator one scroll. Anything cleverer belongs in
 * Scout, where it can be checked against evidence.
 */
export function looksRelevant(
  call: { title: string; looking: string; format: string | null },
  niche: string | null,
): boolean {
  if (!niche) return false;
  const haystack =
    `${call.title} ${call.looking} ${call.format ?? ""}`.toLowerCase();
  return niche
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 3)
    .some((w) => haystack.includes(w));
}
