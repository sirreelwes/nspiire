import Link from "next/link";
import {
  callMeta,
  closesIn,
  posterAngle,
  posterFor,
  posterSeed,
  spotsLine,
} from "@/lib/calls/poster";

/**
 * A call, as a thing on a wall.
 *
 * The brief is: it must not look like a row in a system. So the card is a
 * poster with a caption — a generated duotone wash carrying the company name
 * and the brand's own words for the feeling, and under it the four facts a
 * creator decides on. No avatars, no badges, no progress bars, and no money
 * this app invented.
 *
 * The wash is derived from the call id (lib/calls/poster.ts), so it is stable
 * across the feed, the detail page and the brand's own list: a creator
 * recognises a call they scrolled past by its colour before they read it.
 */

export type CallCardData = {
  id: string;
  brandAccountId: string;
  title: string;
  looking: string;
  vibe: string | null;
  format: string | null;
  payRange: string | null;
  payMinCents: number | null;
  payMaxCents: number | null;
  postingWindow: string | null;
  spots: number | null;
  closesAt: Date | null;
  brandAccount: { companyName: string };
  brief?: { artistName: string; trackUrl: string } | null;
};

/** The wash itself. Also used behind the composer's live preview. */
export function Poster({
  seed,
  company,
  vibe,
  format,
  tall,
  children,
}: {
  seed: string;
  company: string;
  vibe?: string | null;
  format?: string | null;
  /** The detail page gets more room; the feed card gets less. */
  tall?: boolean;
  children?: React.ReactNode;
}) {
  const { from, to } = posterFor(seed);
  return (
    <div
      className={`grain relative flex flex-col justify-between overflow-hidden px-6 py-6 text-white sm:px-8 ${
        tall ? "min-h-64 sm:min-h-80" : "min-h-44 sm:min-h-52"
      }`}
      style={{
        // Two layers: a soft highlight where the light would be, over the
        // duotone itself. The flat gradient alone reads as a filled div; the
        // highlight (plus the grain) is what makes it read as a surface.
        backgroundImage: [
          "radial-gradient(130% 100% at 12% 0%, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0) 58%)",
          `linear-gradient(${posterAngle(seed)}deg, ${from} 0%, ${to} 100%)`,
        ].join(", "),
      }}
    >
      {/* The company, set like a credit line rather than a logo lockup —
          small, letter-spaced, out of the way of the words that matter. */}
      <p className="relative z-10 text-xs font-medium uppercase tracking-[0.22em] text-white/75 sm:text-sm">
        {company}
      </p>

      <div className="relative z-10">
        {vibe && (
          <p
            className={`font-display font-medium leading-[1.1] tracking-tight text-white ${
              tall ? "text-3xl sm:text-5xl" : "text-2xl sm:text-3xl"
            }`}
          >
            {vibe}
          </p>
        )}
        {format && (
          <p className="mt-3 inline-block rounded-full border border-white/35 px-3 py-1 text-xs uppercase tracking-[0.14em] text-white/90 sm:text-sm">
            {format}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * One card in the feed.
 *
 * The whole card is the link. A creator scrolling on a phone should not have
 * to find a 44px target inside it, and a card with three competing links is
 * how you get a tap that does the wrong thing.
 */
export function CallCard({
  call,
  href,
  chosenCount = 0,
  /** Set when the call matches this creator's niche — one small mark, not a score. */
  forYou,
  /** What this creator has already done about it, if anything. */
  standing,
}: {
  call: CallCardData;
  href: string;
  chosenCount?: number;
  forYou?: boolean;
  standing?: string | null;
}) {
  const meta = callMeta(call);
  const spots = spotsLine(call.spots, chosenCount);
  const closes = closesIn(call.closesAt);

  // The poster always carries a line of type. A brand that skipped the vibe
  // field gets its headline up there instead of a half-empty wash — and then
  // the headline is not repeated underneath, because a card that says the
  // same sentence twice reads as a bug.
  const overline = call.vibe || call.title;

  return (
    <li className="group">
      <Link
        href={href}
        className="block overflow-hidden rounded-[1.75rem] border border-neutral-200 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600"
      >
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          vibe={overline}
          format={call.format}
        />

        <div className="px-6 py-6 sm:px-8">
          {(forYou || standing) && (
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-[var(--logo-accent)] sm:text-sm">
              {standing ?? "Looks like you"}
            </p>
          )}

          {call.vibe && (
            <h3 className="font-display text-2xl font-medium leading-snug tracking-tight sm:text-3xl">
              {call.title}
            </h3>
          )}

          <p className="mt-2 text-base leading-snug text-neutral-600 dark:text-neutral-300">
            {call.looking}
          </p>

          {call.brief && (
            <p className="mt-2 text-base leading-snug text-neutral-500">
              The song is {call.brief.artistName}&apos;s.
            </p>
          )}

          {/* The facts, as a caption: one line, separated by air rather than
              by borders. A four-cell table here is what made the old surfaces
              read as a pipeline. */}
          {(meta || spots || closes) && (
            <p className="mt-4 text-base text-neutral-500">
              {[meta, spots, closes].filter(Boolean).join("  ·  ")}
            </p>
          )}
        </div>
      </Link>
    </li>
  );
}
