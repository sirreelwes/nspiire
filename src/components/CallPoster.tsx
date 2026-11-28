import Link from "next/link";
import { payParts } from "@/lib/calls/match";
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
  headline,
  overline,
  format,
  pay,
  tall,
  children,
}: {
  seed: string;
  company: string;
  /**
   * The campaign's own name, and the largest type on the poster. This used
   * to be the "three words for the feeling" line, with the name set small
   * underneath -- which meant a poster whose biggest words were "balmy,
   * backlit, nearly midnight" and no sign of what the campaign was called.
   * A creator scanning a feed is looking for the thing, not the mood.
   */
  headline?: string | null;
  /** The feeling, if the brand gave one. Art direction, so it sits above the
   *  name at caption size rather than standing in for it. */
  overline?: string | null;
  format?: string | null;
  /**
   * What it pays, from `payParts()` — the amount and its unit kept apart so
   * the figure can be set large. Opposite the company name, because it is the
   * fact a creator decides on and the one they are scrolling to find.
   */
  pay?: { amount: string; unit: string | null } | null;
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
      {/* The credit line and the price, at opposite ends of the same row.
          The company is set small and letter-spaced, out of the way of the
          words that matter; the price is the loudest thing up here after the
          headline, because "what does it pay" is the question a creator is
          actually scrolling with. */}
      {/* Wraps rather than clips. Below about 340px the credit line and the
          price together need more than the row has, and the card's own
          overflow-hidden means the loser is silently cut off mid-number —
          "$400–2,00". Allowed to wrap, the price drops to its own line and
          stays right-aligned, which is a worse layout and a readable one. */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-x-5 gap-y-2">
        <p className="text-xs font-medium uppercase tracking-[0.22em] text-white/75 sm:text-sm">
          {company}
        </p>

        {pay && (
          /* Wider on a phone than on a desktop, which looks backwards and
             is not: at 375px a plain "$400–2,000" is already most of the
             line, and half the row breaks it across two. The company name
             is small and wraps without complaint, so it yields first. */
          <p className="ml-auto max-w-[62%] shrink-0 text-right sm:max-w-[48%]">
            {pay.unit ? (
              <>
                <span
                  className={`block font-display font-medium leading-none tracking-tight text-white ${
                    tall ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl"
                  }`}
                >
                  {pay.amount}
                </span>
                <span className="mt-1.5 block text-[0.6875rem] uppercase tracking-[0.18em] text-white/70 sm:text-xs">
                  {pay.unit}
                </span>
              </>
            ) : (
              /* No unit means this is the brand's own free-text line from
                 before the band — a phrase, not a figure. Set at the credit
                 line's weight so a long one wraps quietly instead of
                 shouting a sentence across the poster. */
              <span className="block text-sm leading-snug text-white/85 sm:text-base">
                {pay.amount}
              </span>
            )}
          </p>
        )}
      </div>

      <div className="relative z-10">
        {overline && (
          <p className="mb-2 text-[0.6875rem] uppercase tracking-[0.18em] text-white/70 sm:text-xs">
            {overline}
          </p>
        )}
        {headline && (
          <p
            className={`font-display font-medium leading-[1.1] tracking-tight text-white ${
              tall ? "text-3xl sm:text-5xl" : "text-2xl sm:text-3xl"
            }`}
          >
            {headline}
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
  /**
   * The audience this call asks for, when this creator is under it. Set, and
   * the card says so quietly rather than being removed from the feed: they
   * can still read it, and the number is the only thing in the way.
   */
  needs,
  requirement,
  qualifiedOnly,
}: {
  call: CallCardData;
  href: string;
  chosenCount?: number;
  forYou?: boolean;
  standing?: string | null;
  needs?: string | null;
  /**
   * The audience this call asks for, from requirementsLine() — printed on
   * every card that passes it, whether or not the viewer clears it, because
   * "what does it pay and am I big enough" are the two questions a creator
   * scrolls the feed with. `needs` is the separate, quieter mark that says
   * THIS viewer is under it.
   */
  requirement?: string | null;
  /** The brand limited this call to qualified creators. */
  qualifiedOnly?: boolean;
}) {
  const pay = payParts(call);
  // With the Pays / Followers row below, the pay is already said in words;
  // the caption keeps format and dates only rather than saying it a third time.
  const meta = requirement
    ? [call.format, call.postingWindow].filter(Boolean).join("  ·  ")
    : callMeta(call);
  const spots = spotsLine(call.spots, chosenCount);
  const closes = closesIn(call.closesAt);

  return (
    <li className="group">
      <Link
        href={href}
        className="block overflow-hidden rounded-[1.75rem] border border-neutral-200 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600"
      >
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          headline={call.title}
          overline={call.vibe}
          format={call.format}
          pay={pay}
        />

        <div className="px-6 py-6 sm:px-8">
          {(forYou || standing) && (
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-[var(--logo-accent)] sm:text-sm">
              {standing ?? "Looks like you"}
            </p>
          )}

          {/* Grey, never the accent. The accent is for the marks that mean
              "this is yours"; a card you cannot answer yet must not wear the
              same colour as one you can. */}
          {needs && (
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-neutral-400 sm:text-sm">
              Over your numbers — needs {needs}
            </p>
          )}

          {/* The name is on the poster now, so the body is what they are
              actually asking for rather than the title a second time. */}
          <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
            {call.looking}
          </p>

          {call.brief && (
            <p className="mt-2 text-base leading-snug text-neutral-500">
              The song is {call.brief.artistName}&apos;s.
            </p>
          )}

          {/* The two numbers, side by side and in words, under the poster
              that already sets the pay large. A card that only said the pay
              in the wash would leave "how big do I have to be" to the detail
              page, and that is the question that decides whether to tap. */}
          {requirement && (
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-neutral-400">
                  Pays
                </dt>
                <dd className="mt-1 text-base font-medium">
                  {pay ? `${pay.amount}${pay.unit ? ` ${pay.unit}` : ""}` : "Not listed"}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.14em] text-neutral-400">
                  Followers needed
                </dt>
                <dd className="mt-1 text-base font-medium">{requirement}</dd>
              </div>
            </dl>
          )}
          {qualifiedOnly && (
            <p className="mt-3 text-xs uppercase tracking-[0.14em] text-neutral-400">
              Only shown to qualified creators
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
