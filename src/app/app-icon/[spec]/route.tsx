import { ImageResponse } from "next/og";
import { MARK_GROUND, markDataUri } from "@/lib/mark";

/**
 * The PNG icons app/manifest.ts points at — what Android uses for the home
 * screen, and what Chrome's install prompt shows.
 *
 * These are a route rather than files in public/ for the same reason
 * opengraph-image is: the mark is pure geometry, so drawing it from
 * src/lib/mark keeps one copy of the coordinates and puts no binaries in the
 * tree. generateStaticParams prerenders all three at build time, so a home
 * screen launch is not waiting on a rasteriser.
 *
 * They are also not the `icon` file convention, because the manifest needs a
 * URL it can name: Next spells a generated icon's URL with a cache-busting
 * query it owns, which nothing else can reference.
 *
 * Why three. 192 and 512 are the two sizes Chrome requires before it will
 * offer to install at all. The third is the maskable copy: Android crops an
 * icon to whatever shape the launcher uses and only guarantees a circle of 80%
 * of the side, so the mark has to fit inside that circle, not the square. At
 * this aspect (615 x 1096.5, so 0.561 wide) the bounding box inscribes the
 * circle at 0.698 of the side; 0.68 is that with a little air. The non-maskable
 * pair is drawn larger because nothing crops it.
 */

const SPECS = {
  "192": { side: 192, markHeight: 154 },
  "512": { side: 512, markHeight: 410 },
  "512-maskable": { side: 512, markHeight: 348 },
} as const;

type Spec = keyof typeof SPECS;

export function generateStaticParams() {
  return Object.keys(SPECS).map((spec) => ({ spec }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ spec: string }> },
) {
  const { spec } = await params;
  const icon = SPECS[spec as Spec];
  if (!icon) return new Response("Not found", { status: 404 });

  const size = { width: icon.side, height: icon.side };
  return new ImageResponse(
    (
      /* eslint-disable-next-line @next/next/no-img-element -- satori, not a
         browser: next/image does not exist inside ImageResponse. */
      <img
        src={markDataUri({
          ...size,
          markHeight: icon.markHeight,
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
