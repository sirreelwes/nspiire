/**
 * Pulling a company's own wordmark off its own website.
 *
 * A brand signed into their console should see their mark, not ours with
 * their name typeset beside it. The mark already exists in public, and on a
 * fashion or DTC site it is nearly always vector, because it has to recolour
 * on scroll and stay sharp on a phone.
 *
 * It is not always inline, though, and a first pass that only looked for
 * inline <svg> marked `logo` found 1 site in 13. The misses were mostly ours:
 * `header__logo` does not match /\blogo\b/, because an underscore is a word
 * character; a logo shipped as <img src="logo.svg"> has no inline SVG to
 * find at all; and a sprite reference (<use href="#logo">) points at a
 * <symbol> sitting elsewhere in the same page. All three are handled below.
 * What is left over is a site that blocks us outright (403) or ships the
 * mark as a raster, and those fall back to setting the name in type.
 *
 * WHY REBUILD RATHER THAN SANITISE
 *
 * The naive version takes their <svg> and drops it into our page. That is
 * third-party markup rendered same-origin, and SVG is not a picture format —
 * it carries <script>, event handlers, <foreignObject> (arbitrary HTML),
 * external <use href>, and <image> pointing anywhere. Filtering that safely
 * means enumerating every bad thing, and the list grows with the platform.
 *
 * So nothing of theirs is kept. We read the viewBox and the geometry
 * attributes — a path's `d`, a circle's centre and radius — and emit a new
 * document containing only those. An attribute that is not on the list below
 * cannot survive, because nothing copies it: the output is built from parsed
 * numbers and path data, not from their string. A logo that cannot be
 * expressed that way (a raster, live text, a gradient mesh) is refused rather
 * than half-rendered, and the caller falls back to setting the name in type.
 *
 * Path data itself is inert — it is a list of coordinates, and the only abuse
 * available is making it enormous, which the size caps cover.
 */

/** Geometry we know how to re-emit. Anything else means we refuse. */
const SHAPES = ["path", "circle", "ellipse", "rect", "polygon", "polyline", "line"] as const;
type Shape = (typeof SHAPES)[number];

/**
 * Per-shape attribute allowlist. Pure geometry plus the two winding rules,
 * which are not decoration: a counter in an 'o' or a 'p' disappears without
 * them, so a wordmark rebuilt without fill-rule comes out as blobs.
 */
const GEOMETRY: Record<Shape, string[]> = {
  path: ["d", "fill-rule", "clip-rule"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  rect: ["x", "y", "width", "height", "rx", "ry"],
  polygon: ["points", "fill-rule"],
  polyline: ["points"],
  line: ["x1", "y1", "x2", "y2"],
};

/** Markup that means this is not a logo we can carry across. */
const DISQUALIFYING = /<(script|foreignObject|image|use|text|tspan|iframe|style|animate|set)\b/i;

/** Caps. A wordmark is a few kB of path data; anything near these is not one. */
const MAX_HTML = 16_000_000;
const MAX_SVG = 120_000;
const MAX_OUTPUT = 40_000;
const MAX_SHAPES = 400;

export type BrandLogo = {
  /** A fresh SVG document. Monochrome, inherits currentColor. */
  svg: string;
  viewBox: string;
  /** width / height, so a header can size by height and reserve the width. */
  aspect: number;
  /** How we found it, for an operator deciding whether to trust it. */
  found: "aria-label" | "class" | "id" | "img";
  shapes: number;
};

export type LogoRefusal = {
  reason: string;
  /** What we saw, when something logo-shaped was there but unusable. */
  detail?: string;
};

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"))
    ?? tag.match(new RegExp(`\\b${name}\\s*=\\s*'([^']*)'`, "i"));
  return m ? m[1] : null;
}

/** XML-escape a value we are about to put back inside quotes. */
function esc(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Path data and points lists are numbers, commands and separators. Anything
 * else in there is somebody being clever, and we would rather lose the logo.
 */
const SAFE_GEOMETRY = /^[\d\s,.+\-eEa-zA-Z%]*$/;

/**
 * Resolve a sprite reference against the page it came from.
 *
 * A site that uses one SVG sprite writes `<use href="#logo"/>` and keeps the
 * geometry in a `<symbol id="logo">` somewhere else in the document, usually
 * hidden at the top of <body>. Without this the extractor sees an element it
 * refuses and reports a logo it could actually have had. Only same-document
 * fragments are followed -- a href pointing at another file is left alone and
 * will be refused, because fetching it is a second request to an arbitrary
 * URL for no gain over the <img> path below.
 */
function resolveSprite(svg: string, page: string): string {
  return svg.replace(/<use\b[^>]*?>(?:<\/use>)?/gi, (tag) => {
    const ref = attr(tag, "href") ?? attr(tag, "xlink:href");
    if (!ref || !ref.startsWith("#")) return tag;
    const id = ref.slice(1).replace(/[^\w-]/g, "");
    if (!id) return tag;
    const sym = page.match(new RegExp(`<(symbol|g)\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)<\\/\\1>`, "i"));
    return sym ? sym[2] : tag;
  });
}

/**
 * Is this rect the whole canvas? A plate behind the letters, in other words,
 * which is background and not mark. Generous tolerance: a plate is often
 * drawn a hair outside the box to avoid a seam at the edge.
 */
function coversViewBox(tag: string, box: number[]): boolean {
  const n = (a: string) => Number(attr(tag, a) ?? NaN);
  const [, , bw, bh] = box;
  const w = n("width");
  const h = n("height");
  if (!Number.isFinite(w) || !Number.isFinite(h)) return false;
  return w >= bw * 0.98 && h >= bh * 0.98;
}

function rebuild(svg: string, found: BrandLogo["found"], page?: string): BrandLogo | LogoRefusal {
  if (page && /<use\b/i.test(svg)) svg = resolveSprite(svg, page);
  if (svg.length > MAX_SVG) return { reason: "svg too large", detail: `${svg.length} bytes` };

  const bad = svg.match(DISQUALIFYING);
  if (bad) return { reason: "not expressible as geometry", detail: `contains <${bad[1]}>` };

  const open = svg.match(/<svg\b[^>]*>/i);
  if (!open) return { reason: "no svg element" };

  const viewBox = attr(open[0], "viewBox");
  if (!viewBox) return { reason: "no viewBox", detail: "cannot scale without one" };
  const box = viewBox.trim().split(/[\s,]+/).map(Number);
  if (box.length !== 4 || box.some((n) => !Number.isFinite(n)) || box[2] <= 0 || box[3] <= 0) {
    return { reason: "unusable viewBox", detail: viewBox };
  }

  const out: string[] = [];
  for (const name of SHAPES) {
    const re = new RegExp(`<${name}\\b([^>]*?)/?>`, "gi");
    for (const m of svg.matchAll(re)) {
      if (out.length >= MAX_SHAPES) return { reason: "too many shapes", detail: `over ${MAX_SHAPES}` };
      // Everything we emit is painted in the surface's ink, so a shape that
      // was not painted in the original must be dropped rather than
      // recoloured. Edikted's logo file opens with a full-bleed rect behind
      // the letters: carried across blind it stops being a background and
      // becomes a black bar with the wordmark hidden underneath it.
      const fill = (attr(m[1], "fill") ?? "").trim().toLowerCase();
      if (fill === "none" || fill === "transparent") continue;
      if ((attr(m[1], "opacity") ?? "") === "0") continue;
      if ((attr(m[1], "display") ?? "").toLowerCase() === "none") continue;
      if (name === "rect" && coversViewBox(m[1], box)) continue;

      const parts: string[] = [];
      for (const a of GEOMETRY[name]) {
        const v = attr(m[1], a);
        if (v == null) continue;
        if (!SAFE_GEOMETRY.test(v)) return { reason: "unexpected characters in geometry", detail: a };
        parts.push(`${a}="${esc(v)}"`);
      }
      // A shape with no geometry of its own draws nothing; dropping it keeps
      // the output honest about how much we actually carried across.
      if (parts.length) out.push(`<${name} ${parts.join(" ")}/>`);
    }
  }
  if (!out.length) return { reason: "no geometry found" };

  const built =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${esc(viewBox)}" fill="currentColor">` +
    out.join("") +
    `</svg>`;
  if (built.length > MAX_OUTPUT) return { reason: "rebuilt svg too large", detail: `${built.length} bytes` };

  return { svg: built, viewBox, aspect: box[2] / box[3], found, shapes: out.length };
}

/** True once the object is a logo rather than a refusal. */
export function isLogo(r: BrandLogo | LogoRefusal): r is BrandLogo {
  return "svg" in r;
}

/**
 * Find the <svg> that is most likely the site's own wordmark.
 *
 * Ranked by how explicitly the site says so. aria-label carrying the company
 * name is the strongest signal available and the one accessibility work puts
 * there; a class or id of "logo" is the convention; a bare <svg> inside the
 * link home is the last guess, and only when there is exactly one.
 */
export function extractWordmark(html: string, companyName: string): BrandLogo | LogoRefusal {
  if (html.length > MAX_HTML) return { reason: "page too large" };

  // Each candidate is an element's opening tag plus everything to its close.
  const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)].map((m) => ({ svg: m[0], at: m.index ?? 0 }));
  if (!svgs.length) return { reason: "no inline svg on the page" };

  const name = companyName.trim().toLowerCase();
  const near = (at: number) => html.slice(Math.max(0, at - 900), at).toLowerCase();

  const ranked: { svg: string; found: BrandLogo["found"] }[] = [];
  for (const { svg, at } of svgs) {
    const before = near(at);
    const self = svg.slice(0, svg.indexOf(">") + 1).toLowerCase();
    if (name && (before.includes(`aria-label="${name}"`) || self.includes(`aria-label="${name}"`))) {
      ranked.push({ svg, found: "aria-label" });
    } else if (/class="[^"]*logo/i.test(before) || /class="[^"]*logo/i.test(self)) {
      ranked.push({ svg, found: "class" });
    } else if (/id="[^"]*logo/i.test(before) || /id="[^"]*logo/i.test(self)) {
      ranked.push({ svg, found: "id" });
    }
  }

  if (!ranked.length) return { reason: "no svg marked as a logo", detail: `${svgs.length} inline svg on the page` };

  // Widest first. A header lockup wants the horizontal wordmark, and when a
  // site marks both its wordmark and its square favicon-glyph as "logo", the
  // wide one is the one worth carrying.
  const built = ranked.map((c) => rebuild(c.svg, c.found, html)).filter(isLogo);
  if (!built.length) {
    const first = rebuild(ranked[0].svg, ranked[0].found, html);
    return isLogo(first) ? first : first;
  }
  built.sort((a, b) => b.aspect - a.aspect);
  return built[0];
}

/**
 * The src of an <img> the page presents as its logo.
 *
 * Plenty of sites ship the mark as a file rather than inline it, and that
 * file is usually the same vector artwork. Only SVG is worth following: a
 * PNG would have to be stored as bytes, cannot take the surface's ink
 * colour, and looks soft next to type at any size we did not ask for.
 */
export function findLogoImage(html: string, companyName: string): string | null {
  const name = companyName.trim().toLowerCase();
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = attr(tag, "src") ?? attr(tag, "data-src");
    if (!src || !/\.svg(\?|$)/i.test(src)) continue;
    // The company name is matched against what the markup SAYS, never
    // against the src: the src is on their own domain, so "glassons" appears
    // in the URL of every image they serve -- which is how a first pass came
    // back with a country flag for Glassons and a map pin for Aje. Only the
    // filename is read from the src, never the host or the path.
    const says = `${attr(tag, "class") ?? ""} ${attr(tag, "id") ?? ""} ${attr(tag, "alt") ?? ""}`.toLowerCase();
    const file = (src.split("?")[0].split("/").pop() ?? "").toLowerCase();
    if (says.includes("logo") || file.includes("logo") || (name && says.includes(name))) return src;
  }
  return null;
}

/** Rebuild a standalone .svg file the same way as an inline one. */
export function extractFromSvgFile(svg: string): BrandLogo | LogoRefusal {
  return rebuild(svg, "img");
}

/**
 * Fetch a company's home page and pull the wordmark out of it.
 *
 * Only ever the brand's own site, read the way any visitor reads it. Nothing
 * about the account, the user or Nspiire goes with the request.
 */
export async function fetchWordmark(
  website: string,
  companyName: string,
  { timeoutMs = 15_000 }: { timeoutMs?: number } = {},
): Promise<BrandLogo | LogoRefusal> {
  let url: URL;
  try {
    url = new URL(website);
  } catch {
    return { reason: "unusable website", detail: website };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { reason: "unusable website", detail: url.protocol };
  }

  const stop = AbortSignal.timeout(timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, {
      signal: stop,
      redirect: "follow",
      // Named so a site's logs can see who called and block it if they want.
      // Nothing identifying the account or the person goes in the request.
      headers: { accept: "text/html", "user-agent": "nspiire-logo-fetch/1.0" },
    });
  } catch (e) {
    return { reason: "could not reach the site", detail: e instanceof Error ? e.message : String(e) };
  }
  if (!res.ok) return { reason: "site refused", detail: `HTTP ${res.status}` };

  const html = await res.text();
  const inline = extractWordmark(html, companyName);
  if (isLogo(inline)) return inline;

  // Nothing inline worth having. The page may still point at the artwork.
  const src = findLogoImage(html, companyName);
  if (!src) return inline;

  let file: URL;
  try {
    file = new URL(src, res.url || url);
  } catch {
    return inline;
  }
  let img: Response;
  try {
    img = await fetch(file, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
      headers: { accept: "image/svg+xml", "user-agent": "nspiire-logo-fetch/1.0" },
    });
  } catch {
    return inline;
  }
  if (!img.ok) return inline;
  const text = await img.text();
  const fromFile = extractFromSvgFile(text);
  // The inline refusal is the more useful one to report when both fail: it
  // says what was on the page, not what was in a file we guessed at.
  return isLogo(fromFile) ? fromFile : inline;
}
