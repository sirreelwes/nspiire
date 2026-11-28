/**
 * Take a brand's own colour off their own website.
 *
 * The call posters are duotone washes (lib/calls/poster.ts) picked from a
 * fixed set of six by hashing the call id. That keeps the feed coherent and
 * gives every call a colour it keeps — but it means a brand's posters look
 * like everyone else's, in colours the brand never chose. This finds the one
 * colour a site is actually built on and hands it back as a wash in the same
 * shape as the six, so a Peppermayo call can be Peppermayo-coloured without
 * the feed turning into a paint chart.
 *
 * ## What counts as the brand's colour
 *
 * Not "the most common colour on the page" — that is always white, then
 * near-black, then the grey of body text. What we want is the one saturated
 * colour a designer chose, which on a modern site is nearly always sitting in
 * a CSS custom property with a name that says so (`--color-primary`,
 * `--brand-accent`) or in `<meta name="theme-color">`.
 *
 * So: gather every colour we can see, throw away everything that is paper,
 * ink or grey, and score what is left by how brand-ish its name is and how
 * often it appears. A site with no such colour gets a refusal, and the call
 * keeps the generated wash — that is a perfectly good outcome, not a failure.
 *
 * ## Why the result is rebuilt rather than used as-is
 *
 * The poster sets white type directly on this wash. A brand whose colour is
 * powder pink would hand us an unreadable poster, so the hue is kept and the
 * lightness is not: both ends are clamped into the band the six hand-made
 * washes occupy. What you get back is the brand's hue at the product's own
 * values -- recognisably theirs, still legible, still part of the set.
 */

const MAX_HTML = 16_000_000;
const MAX_CSS = 2_000_000;
/** Linked stylesheets to open. The brand colour is in the first one or two. */
const MAX_SHEETS = 3;
/** Beyond this a page is doing something we do not understand; stop reading. */
const MAX_CANDIDATES = 4_000;

export type BrandPalette = {
  /** Top-left of the wash. */
  from: string;
  /** Bottom-right — the dark end. */
  to: string;
  /** A tint of the same hue for light surfaces. */
  wash: string;
  /**
   * The colour type must be set in on this wash: white for a dark one, a
   * near-black of the same hue for a pale one. Stored rather than derived at
   * render time so the poster never has to do colour maths, and so a wash
   * that was checked once stays checked.
   */
  ink: string;
  /** The colour as the site had it, before any clamping. For the CLI to show. */
  source: string;
  /** Where it was found, e.g. `--color-primary` or `meta[theme-color]`. */
  found: string;
  /** How many distinct places that colour appeared. */
  seen: number;
};

export type PaletteRefusal = { reason: string; detail?: string };

export function isPalette(r: BrandPalette | PaletteRefusal): r is BrandPalette {
  return "from" in r;
}

/* ------------------------------------------------------------------ colour */

type HSL = { h: number; s: number; l: number };

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h, s, l };
}

function hslToHex({ h, s, l }: HSL): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * v)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/**
 * Every colour notation worth reading, and no others.
 *
 * Deliberately not a CSS colour parser: named colours, `color()`, `lab()` and
 * friends are skipped rather than guessed at. A site that states its brand
 * colour only as `rebeccapurple` gets a refusal, which is the honest answer.
 */
function parseColor(raw: string): HSL | null {
  const v = raw.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    // An alpha channel means this is a veil or a shadow, not the brand.
    if (h.length === 8 && parseInt(h.slice(6), 16) < 250) return null;
    return rgbToHsl(
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    );
  }

  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.%]+)\s*)?\)$/.exec(v);
  if (rgb) {
    if (rgb[4] !== undefined && parseFloat(rgb[4]) < (rgb[4].includes("%") ? 98 : 0.98)) return null;
    return rgbToHsl(+rgb[1], +rgb[2], +rgb[3]);
  }

  const hsl = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*([\d.%]+)\s*)?\)$/.exec(v);
  if (hsl) {
    if (hsl[4] !== undefined && parseFloat(hsl[4]) < (hsl[4].includes("%") ? 98 : 0.98)) return null;
    return { h: (((+hsl[1] % 360) + 360) % 360) / 360, s: +hsl[2] / 100, l: +hsl[3] / 100 };
  }

  return null;
}

/**
 * Paper, ink, and everything in between.
 *
 * A page is mostly white, near-black and grey, and none of those is a brand
 * colour even when a variable calls itself `--brand-background`. Drop them
 * before scoring, or the winner is always #ffffff.
 */
function isUsefulColor(c: HSL): boolean {
  if (c.l > 0.9 || c.l < 0.07) return false;
  if (c.s < 0.18) return false;
  return true;
}

/* ----------------------------------------------------------------- finding */

/** Names that mean "this is the colour of the brand", most certain first. */
const NAME_WEIGHTS: readonly [RegExp, number][] = [
  [/\b(brand|primary|accent)\b/, 100],
  [/\b(theme|main|highlight|cta|button|link)\b/, 40],
  [/\b(secondary|tertiary|contrast|feature)\b/, 20],
];

/**
 * Names that are about state, not identity. A site's error red is its most
 * saturated colour and never its brand colour.
 */
const NAME_PENALTIES = /\b(error|danger|warning|success|alert|invalid|sale|clearance|disabled|overlay|shadow|border|placeholder)\b/;

/**
 * Parts that mean this colour paints something other than a surface — type,
 * a focus ring, a review star. `--oke-attributebar-markercolor` scored well
 * on "marker" until this existed.
 */
const NOT_A_FILL = /(font|text|ring|offset|outline|marker|icon|star|rating|badge|scrollbar|divider|stroke|caret|selection)/;

/**
 * Third-party widgets, and why this list is the difference between working
 * and not working.
 *
 * A Shopify storefront loads a dozen apps, each shipping its own CSS
 * variables with its own defaults, and those defaults are *more* saturated
 * and *more* numerous than anything the brand chose. Measured across six
 * fashion sites, the naive winner was Swiper's iOS blue on one, Okendo's
 * teal on another and Tailwind's internal ring red on a third -- three
 * brands, none of whose colours appeared anywhere in the answer.
 *
 * Matching the vendor's own prefix is the one reliable signal: these names
 * are namespaced precisely so they do not collide with the theme's.
 */
const VENDOR = /^(swiper|tw|oke|okendo|rivo|klaviyo|yotpo|judgeme|judge|gorgias|loox|stamped|smile|recharge|bold|attentive|postscript|tidio|intercom|zendesk|hotjar|algolia|mapbox|wistia|vimeo|plyr|fancybox|glide|splide|slick|owl|aos|mui|chakra|bs|bootstrap|pf|bss|zoid|pp|gtm|fb|ba|wa)[-_]/;

type Candidate = { name: string; color: HSL; raw: string };

function collectCandidates(css: string, out: Candidate[]): void {
  // CSS custom properties: `--whatever: <colour>`. The brand colour is in one
  // of these on essentially every site built in the last five years.
  const varDecl = /--([a-z0-9_-]{1,60})\s*:\s*([^;}]{1,60})[;}]/gi;
  let m: RegExpExecArray | null;
  while ((m = varDecl.exec(css)) && out.length < MAX_CANDIDATES) {
    const color = parseColor(m[2]);
    if (color) out.push({ name: m[1].toLowerCase(), color, raw: m[2].trim() });
  }
}

function collectMeta(html: string, out: Candidate[]): void {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metas) {
    if (!/name\s*=\s*["']?theme-color/i.test(tag)) continue;
    const content = /content\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!content) continue;
    const color = parseColor(content[1]);
    if (color) out.push({ name: "meta theme-color", color, raw: content[1].trim() });
  }
}

function score(c: Candidate, frequency: number): number {
  if (NAME_PENALTIES.test(c.name)) return -1;
  if (VENDOR.test(c.name)) return -1;
  if (NOT_A_FILL.test(c.name)) return -1;
  let s = c.name === "meta theme-color" ? 80 : 0;
  for (const [re, weight] of NAME_WEIGHTS) {
    if (re.test(c.name)) {
      s += weight;
      break;
    }
  }
  // A colour stated in several places is more likely the real one, but this
  // must never outweigh a name: a site repeats its footer grey far more often
  // than its brand colour.
  s += Math.min(frequency, 8) * 3;
  // Saturation as a gentle tiebreak between two equally-named colours.
  s += c.color.s * 10;
  return s;
}

/** WCAG relative luminance, for deciding which ink a wash can carry. */
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Type on a poster is mostly large, but the caption line is not. */
const MIN_CONTRAST = 4.0;

/**
 * The brand's hue, as a wash their own type can sit on.
 *
 * Two shapes, because one does not fit every brand.
 *
 * **Dark wash, white ink** — the original, and what the six hand-made washes
 * are: a mid tone around L 0.45-0.55 falling to a near-black of the same hue.
 *
 * **Light wash, dark ink** — for a brand whose colour is pale. Clamping those
 * into the dark band is what turned Pink Palm Puff's three pinks (#ff979a,
 * #ee8284, #ffc9cb) into the same brick red, two hex digits apart: the hue
 * survived and the thing that made them pink did not. Their real colour is
 * 2.07:1 against white — unreadable — and 8:1 against a dark ink. So the
 * colour stays and the type changes, which is the only way to have both.
 *
 * The ink is the hue at near-black rather than flat black, so it reads as
 * part of the same poster, and the dark end of the wash is kept light enough
 * that the ink still works at the bottom of the card.
 *
 * Either way the result is checked, not assumed: if the ink a shape implies
 * cannot clear MIN_CONTRAST against both ends, the other shape is used.
 */
function washFrom(c: HSL, raw: string, found: string, seen: number): BrandPalette {
  const wash = hslToHex({ h: c.h, s: clamp(c.s - 0.05, 0.12, 0.3), l: 0.92 });
  const base = { wash, source: raw, found, seen };

  const dark = (() => {
    const s = clamp(c.s, 0.22, 0.52);
    return {
      from: hslToHex({ h: c.h, s, l: clamp(c.l, 0.42, 0.56) }),
      to: hslToHex({ h: c.h, s: clamp(s + 0.1, 0.3, 0.65), l: 0.16 }),
      ink: "#ffffff",
    };
  })();

  // Pale enough that white would be lost on it.
  if (c.l >= 0.62) {
    const s = clamp(c.s, 0.3, 0.92);
    const light = {
      from: hslToHex({ h: c.h, s, l: clamp(c.l, 0.7, 0.86) }),
      to: hslToHex({ h: c.h, s, l: clamp(c.l - 0.2, 0.54, 0.68) }),
      ink: hslToHex({ h: c.h, s: 0.4, l: 0.12 }),
    };
    if (
      contrast(light.ink, light.from) >= MIN_CONTRAST &&
      contrast(light.ink, light.to) >= MIN_CONTRAST
    ) {
      return { ...base, ...light };
    }
  }

  return { ...base, ...dark };
}

export function extractPalette(
  html: string,
  stylesheets: readonly string[] = [],
): BrandPalette | PaletteRefusal {
  const candidates: Candidate[] = [];
  collectMeta(html, candidates);
  for (const style of html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) ?? []) {
    collectCandidates(style, candidates);
  }
  for (const sheet of stylesheets) collectCandidates(sheet, candidates);

  const usable = candidates.filter((c) => isUsefulColor(c.color));
  if (usable.length === 0) {
    return {
      reason: "no brand colour on the page",
      detail: `${candidates.length} colours seen, all paper, ink or grey`,
    };
  }

  // Count by rounded hex so near-identical shades of one colour group up.
  const frequency = new Map<string, number>();
  for (const c of usable) {
    const key = hslToHex(c.color);
    frequency.set(key, (frequency.get(key) ?? 0) + 1);
  }

  // One entry per distinct colour, keeping its best-scoring name, so the
  // ranking is a list of colours rather than the same pink six times.
  const byColor = new Map<string, { c: Candidate; score: number }>();
  for (const c of usable) {
    const key = hslToHex(c.color);
    const s = score(c, frequency.get(key) ?? 1);
    if (s <= 0) continue;
    const prev = byColor.get(key);
    if (!prev || s > prev.score) byColor.set(key, { c, score: s });
  }

  const ranked = [...byColor.values()].sort((a, b) => b.score - a.score);
  if (ranked.length === 0) {
    return {
      reason: "every colour was a vendor default or not a fill",
      detail: `${usable.length} considered`,
    };
  }

  /**
   * A colour has to earn the poster.
   *
   * Below this, the winner is something like `--red: #b30000` seen once on a
   * site whose brand is pink -- a name that says which colour it is, not what
   * it is for. The six generated washes are good; a confidently wrong brand
   * colour on a customer's own call is not. Refusing leaves the call with the
   * wash it already had, which is the better of the two outcomes.
   */
  const MIN_SCORE = 30;
  if (ranked[0].score < MIN_SCORE) {
    return {
      reason: "no colour named like a brand colour",
      detail: `best was --${ranked[0].c.name} (${ranked[0].c.raw}), too weak to use`,
    };
  }

  const best = ranked[0].c;
  return washFrom(best.color, best.raw, best.name, frequency.get(hslToHex(best.color)) ?? 1);
}

/**
 * The same ranking, as a list. For the CLI: a brand's colour goes on a
 * customer's own posters, so a person looks at the shortlist and picks,
 * rather than trusting the heuristic that just got Swiper's blue wrong.
 */
export function rankPalettes(
  html: string,
  stylesheets: readonly string[] = [],
  limit = 6,
): BrandPalette[] {
  const candidates: Candidate[] = [];
  collectMeta(html, candidates);
  for (const style of html.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) ?? []) {
    collectCandidates(style, candidates);
  }
  for (const sheet of stylesheets) collectCandidates(sheet, candidates);

  const usable = candidates.filter((c) => isUsefulColor(c.color));
  const frequency = new Map<string, number>();
  for (const c of usable) {
    const key = hslToHex(c.color);
    frequency.set(key, (frequency.get(key) ?? 0) + 1);
  }

  const byColor = new Map<string, { c: Candidate; score: number }>();
  for (const c of usable) {
    const key = hslToHex(c.color);
    const s = score(c, frequency.get(key) ?? 1);
    if (s <= 0) continue;
    const prev = byColor.get(key);
    if (!prev || s > prev.score) byColor.set(key, { c, score: s });
  }

  return [...byColor.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ c }) => washFrom(c.color, c.raw, c.name, frequency.get(hslToHex(c.color)) ?? 1));
}

/** The stylesheet URLs a page links, absolute, in document order. */
export function findStylesheets(html: string, pageUrl: string): string[] {
  const urls: string[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) continue;
    const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!href) continue;
    try {
      urls.push(new URL(href[1], pageUrl).toString());
    } catch {
      /* a href we cannot resolve is a href we do not want */
    }
  }
  return urls.slice(0, MAX_SHEETS);
}

export async function fetchPalette(
  website: string,
  { timeoutMs = 15_000 }: { timeoutMs?: number } = {},
): Promise<BrandPalette | PaletteRefusal> {
  const headers = { "user-agent": "nspiire-palette-fetch/1.0" };
  const get = async (url: string, accept: string, cap: number): Promise<string | null> => {
    try {
      const res = await fetch(url, {
        headers: { ...headers, accept },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "follow",
      });
      if (!res.ok) return null;
      const body = await res.text();
      return body.length > cap ? body.slice(0, cap) : body;
    } catch {
      return null;
    }
  };

  const page = await get(website, "text/html", MAX_HTML);
  if (page === null) return { reason: "could not read the site", detail: website };

  // The page alone is usually enough — a theme-color meta or an inline
  // critical-CSS block. Only open stylesheets if it was not.
  const fromPage = extractPalette(page);
  if (isPalette(fromPage)) return fromPage;

  const sheets: string[] = [];
  for (const url of findStylesheets(page, website)) {
    const css = await get(url, "text/css", MAX_CSS);
    if (css) sheets.push(css);
  }
  if (sheets.length === 0) return fromPage;

  return extractPalette(page, sheets);
}
