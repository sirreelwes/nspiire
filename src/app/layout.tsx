import type { Metadata, Viewport } from "next";
import { Jost } from "next/font/google";
import { OnReturn } from "@/components/OnReturn";
import "./globals.css";

/** The logo is set in Jost; self-hosted by next/font so there is no external
 *  request and no layout shift. 400 is the wordmark; 500 and 600 exist for the
 *  display type on the call surfaces, which is the same face doing the same
 *  job one size up. */
const jost = Jost({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jost",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Nspiire",
  description: "Your AI agent. Fire your manager, keep the 20%.",
  /* Absolute, because og:image has to be — a scraper reads the tag with no
     page to resolve a relative path against. This is what makes opengraph-image
     render as https://nspiire.com/opengraph-image... rather than /opengraph-image.
     Hardcoded to production on purpose: a preview deploy should still hand out
     an image URL that resolves for whoever it is sent to. */
  metadataBase: new URL("https://nspiire.com"),
  openGraph: {
    /* iMessage shows the image, then this title, then the domain — it does not
       show the description, so the title carries the line. */
    title: "Nspiire — This is a big deal.",
    description: "Your AI agent. Fire your manager, keep the 20%.",
    url: "/",
    siteName: "Nspiire",
    type: "website",
    locale: "en_US",
  },
  /* Added to the home screen, this is the name under the icon, and what tells
     iOS to launch the app standalone instead of handing it back to Safari with
     its chrome. The icon itself is apple-icon.tsx; the Android side of the same
     thing is manifest.ts, which Next links from every page. */
  appleWebApp: {
    capable: true,
    title: "Nspiire",
    /* Light bar, dark text — the signed-in surfaces are set on white. */
    statusBarStyle: "default",
  },
  twitter: {
    /* Without this X renders the small square thumbnail instead of the banner.
       No twitter:image — X falls back to og:image, and one card to keep is
       better than two that can drift. */
    card: "summary_large_image",
    title: "Nspiire — This is a big deal.",
    description: "Your AI agent. Fire your manager, keep the 20%.",
  },
};

/* The browser's own chrome, tinted to the page's ground so a phone shows one
   continuous colour rather than a white bar over a dark page. The installed
   app takes theme_color from manifest.ts instead, which cannot vary by theme. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${jost.variable}`}>
      <body className="min-h-full flex flex-col font-sans">
        {/* Nothing to look at. It watches for the app being reopened and goes
            and gets the page again, because a standalone app on a phone is
            one document that is never reloaded on its own. */}
        <OnReturn />
        {children}
      </body>
    </html>
  );
}
