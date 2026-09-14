import type { Metadata } from "next";
import { Jost } from "next/font/google";
import "./globals.css";

/** The logo is set in Jost; self-hosted by next/font so there is no external
 *  request and no layout shift. Only weight 400 is used. */
const jost = Jost({
  subsets: ["latin"],
  weight: "400",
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
  twitter: {
    /* Without this X renders the small square thumbnail instead of the banner.
       No twitter:image — X falls back to og:image, and one card to keep is
       better than two that can drift. */
    card: "summary_large_image",
    title: "Nspiire — This is a big deal.",
    description: "Your AI agent. Fire your manager, keep the 20%.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${jost.variable}`}>
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
