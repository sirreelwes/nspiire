/**
 * The Nspiire mark as an SVG string, for the places that need it rasterised
 * rather than rendered in the DOM: the home-screen icons and the link-preview
 * card.
 *
 * One copy of the geometry. src/app/icon.svg is the drawing of record — it
 * carries the note on where every coordinate comes from — and the numbers
 * below are the same four shapes in the same 1000-unit space, so a change
 * there is a change here and nowhere else.
 *
 * The colours are literal, not var(--ink): a rasteriser has no cascade to read
 * them from. These images also land on a ground that is not the site's — a
 * phone's wallpaper, a stranger's message thread — so the ground is passed in
 * and always opaque. iOS composites a transparent home-screen icon on black,
 * which would put dark ink on dark.
 */

const INK = "#141310";
const ACCENT = "#bf5700";

/* The mark's true ink bounds: x 80..695 (615 wide), y -292.5 (the arch's
   apex) .. 734 (the right stem's overshoot below the baseline), so 1026.5
   tall. The arch is shallower than a half circle, so these bounds are 70
   shorter than the semicircle's were — stale bounds do not clip anything,
   they just centre the mark off its own middle. */
const BOUNDS = { x: 80, y: -292.5, w: 615, h: 1026.5 };

const SHAPES = `<path fill="${ACCENT}" d="M92.402,-170.006 A416.7,416.7 0 0 1 682.598,-170.006 L622.402,-109.994 A331.7,331.7 0 0 0 152.598,-109.994 Z"/>
    <polygon fill="${INK}" points="80,-34 165,55 165,700 80,700"/>
    <polygon fill="${INK}" points="610,0 695,0 695,734 610,645"/>
    <polygon fill="${ACCENT}" points="220,112 555,464 555,588 220,236"/>`;

interface MarkOptions {
  /** Canvas size in px. */
  width: number;
  height: number;
  /** How tall to draw the mark, in px. It is tall and narrow, so height is
   *  what sets the scale — width follows at 0.599 of it. */
  markHeight: number;
  /** Opaque ground the mark is centred on. */
  ground: string;
}

/** The mark centred on a ground, as a standalone SVG document. */
export function markOnGround({
  width,
  height,
  markHeight,
  ground,
}: MarkOptions): string {
  const scale = markHeight / BOUNDS.h;
  const x = width / 2 - (BOUNDS.x + BOUNDS.w / 2) * scale;
  const y = height / 2 - (BOUNDS.y + BOUNDS.h / 2) * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${ground}"/>
  <g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(6)})">
    ${SHAPES}
  </g>
</svg>`;
}

/** The same SVG as a data URI, which is how satori wants to be handed it. */
export function markDataUri(options: MarkOptions): string {
  const svg = markOnGround(options);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** The ground every rasterised mark sits on. White, in both themes: a home
 *  screen icon cannot follow prefers-color-scheme — it is baked once — and a
 *  link preview is shown on the sender's ground, not the site's. */
export const MARK_GROUND = "#ffffff";
