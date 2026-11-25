import { ImageResponse } from "next/og";
import { MARK_GROUND, markDataUri } from "@/lib/mark";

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
 * file: the mark is pure geometry (src/lib/mark, shared with the home-screen
 * icons), so there is nothing here to go missing on a build machine.
 */

export const alt = "Nspiire";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* Tall and narrow, so height is what sets the scale. 460 of a 630-high card
   is as large as it goes before the margin stops reading as deliberate — and
   it has to be large, because the card that looks generous at 1200 wide is the
   one that arrives ~300 wide in a text thread. */
const MARK_HEIGHT = 460;

export default function Image() {
  return new ImageResponse(
    (
      <img
        src={markDataUri({
          ...size,
          markHeight: MARK_HEIGHT,
          ground: MARK_GROUND,
        })}
        alt=""
        width={size.width}
        height={size.height}
      />
    ),
    size,
  );
}
