import { ImageResponse } from "next/og";
import { MARK_GROUND, markDataUri } from "@/lib/mark";

/**
 * The icon iOS puts on the home screen when someone adds Nspiire from Safari.
 *
 * 180x180 is the largest size iOS asks for (iPhone at @3x); it downscales for
 * everything else, so one file covers the phone, the iPad and the bookmark
 * bar. PNG, not SVG — apple-touch-icon has never supported SVG.
 *
 * iOS rounds the corners itself and does NOT inset the artwork, so the margin
 * has to be in the image. 0.76 of the height leaves the mark clear of the
 * corner radius (~22% of the side) without shrinking it to a dot.
 */

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <img
        src={markDataUri({ ...size, markHeight: 137, ground: MARK_GROUND })}
        alt=""
        width={size.width}
        height={size.height}
      />
    ),
    size,
  );
}
