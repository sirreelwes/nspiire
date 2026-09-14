import { ImageResponse } from "next/og";

/**
 * The card iMessage, Slack, WhatsApp and X show instead of a bare URL.
 *
 * Only og:image gets a picture; the title and the line under it come from the
 * openGraph block in layout.tsx. So this is the logo and nothing else — at the
 * ~300px wide a phone actually renders it, a wordmark set at this scale would
 * be a grey smear, and the mark holds.
 *
 * 1200x630 is the one size every scraper treats as "big card"; below ~600px
 * wide Apple falls back to a thumbnail strip and the whole point is lost.
 *
 * Drawn as one SVG rather than laid out in satori because that needs no font
 * file: the mark is pure geometry, so there is nothing here to go missing on a
 * build machine.
 */

export const alt = "Nspiire";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* Identical geometry to src/app/icon.svg and <LogoMark> — see the comments in
   icon.svg for where every coordinate comes from. Colours are literal here,
   not var(--ink): a rasteriser has no cascade to read them from, and a link
   preview is always shown on the sender's ground, not the site's. */
const INK = "#141310";
const ACCENT = "#bf5700";

/* The mark's true ink bounds: x 80..695 (615 wide), y -362.5 (the arc's apex) ..734. */
const MARK_H = 1096.5;
/* Tall and narrow, so height is what sets the scale. 460 of a 630-high card
   is as large as it goes before the margin stops reading as deliberate — and
   it has to be large, because the card that looks generous at 1200 wide is the
   one that arrives ~300 wide in a text thread. */
const DRAWN_H = 460;
const scale = DRAWN_H / MARK_H;
const x = size.width / 2 - ((80 + 695) / 2) * scale;
const y = size.height / 2 - ((-362.5 + 734) / 2) * scale;

const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">
  <rect width="${size.width}" height="${size.height}" fill="#ffffff"/>
  <g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(6)})">
    <path fill="${ACCENT}" d="M80,-55 A307.5,307.5 0 0 1 695,-55 L610,-55 A222.5,222.5 0 0 0 165,-55 Z"/>
    <polygon fill="${INK}" points="80,-34 165,55 165,700 80,700"/>
    <polygon fill="${INK}" points="610,0 695,0 695,734 610,645"/>
    <polygon fill="${ACCENT}" points="220,112 555,464 555,588 220,236"/>
  </g>
</svg>`;

export default function Image() {
  return new ImageResponse(
    (
      <img
        src={`data:image/svg+xml;base64,${Buffer.from(card).toString("base64")}`}
        alt=""
        width={size.width}
        height={size.height}
      />
    ),
    size,
  );
}
