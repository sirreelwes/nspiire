import type { MetadataRoute } from "next";
import { MARK_GROUND } from "@/lib/mark";

/**
 * What a phone reads when someone adds Nspiire to their home screen. Next
 * serves this at /manifest.webmanifest and links it from every page's head.
 *
 * display: standalone is the point of it — launched from the home screen the
 * app opens without Safari's or Chrome's chrome, so the console looks like an
 * app rather than a tab.
 *
 * start_url is the marketing page, not a signed-in surface: it is the one
 * route that is public to everyone, and it routes an operator, a creator and a
 * brand onward to their own door. Anything deeper would land a cold install on
 * a redirect to /login.
 *
 * The ground is white rather than the app's --background, which inverts in
 * dark mode. An installed icon and its splash are baked once and cannot
 * follow the theme, so they take the one value that works on either.
 */

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nspiire",
    short_name: "Nspiire",
    description: "Your AI agent. Fire your manager, keep the 20%.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: MARK_GROUND,
    theme_color: MARK_GROUND,
    icons: [
      /* The SVG first: a launcher that can use it gets the mark at any size
         off one file. The PNGs are what Chrome actually requires. */
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      {
        src: "/app-icon/192",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icon/512",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/app-icon/512-maskable",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
