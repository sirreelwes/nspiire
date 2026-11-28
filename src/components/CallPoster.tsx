import Link from "next/link";
import { arch } from "@/components/Button";
import { payParts } from "@/lib/calls/match";
import type { BrandWash } from "@/lib/calls/poster";
import { platformLabel } from "@/lib/creators/standing";
import type { Platform } from "@/lib/creators/onboarding";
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
  brandAccount: {
    companyName: string;
    /** The brand's own wordmark and colours, when stored — see BrandMark
     *  and lib/brands/palette.ts. */
    brand?: ({ logoSvg: string | null } & BrandWash) | null;
  };
  brief?: { artistName: string; trackUrl: string } | null;
};

/** Width over height from an SVG's viewBox; wide (Infinity) if unreadable. */
function markAspect(svg: string): number {
  const m = svg.match(/viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) ([\d.]+)"/);
  if (!m) return Infinity;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return h > 0 ? w / h : Infinity;
}

/** The wash itself. Also used behind the composer's live preview. */
export function Poster({
  seed,
  company,
  brand,
  logoSvg,
  headline,
  platform,
  format,
  pay,
  tall,
  children,
}: {
  seed: string;
  company: string;
  /**
   * The brand's own colours (Brand.themeFrom/To/Wash), when they have them.
   * Without them the poster keeps the wash generated from its seed, which is
   * what every call had before brands brought their own.
   */
  brand?: BrandWash | null;
  /**
   * The brand's own wordmark (Brand.logoSvg), set in place of the typed name
   * when there is one. Same trust story as BrandMark: this string was built by
   * lib/brands/logo.ts out of parsed geometry, never copied from a page, and
   * it paints in currentColor, so it comes out white on the wash.
   */
  logoSvg?: string | null;
  /**
   * The call's title, set at the foot of the poster where the brand's "three
   * words for the feeling" used to stand. The brand's name is the largest
   * type up top; this says which of its campaigns this is.
   */
  headline?: string | null;
  /**
   * Which platform this card is for, already labelled — set only on the
   * split cards a per-platform price produces, where two cards for the same
   * call sit next to each other in the feed and are otherwise identical.
   * Without it those two are the same poster twice.
   */
  platform?: string | null;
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
  const { from, to } = posterFor(seed, brand);
  // A mark with a symbol over its lettering (Pink Palm Puff's palm) is far
  // less wide for its height than a plain wordmark (Peppermayo, 7:1), so at
  // the same box height its lettering comes out a third the size. Under 5:1
  // the box doubles, which brings the lettering back to about the typed
  // name's size. Read off the stored SVG's own viewBox, so no caller has to
  // pass it.
  const stackedMark = logoSvg != null && markAspect(logoSvg) < 5;
  return (
    <div
      className={`grain relative flex flex-col justify-between overflow-hidden px-6 text-white sm:px-8 ${
        /* The tall poster used to stand 16/20rem, which on a call with no
           vibe line left 70-78px of empty wash between the brand block and
           the title -- enough that it read as something failing to render
           rather than as space. Halved, to 38px on both viewports: still a
           band of air holding the two apart, no longer a hole. A call with
           more in it grows past this, as before. */
        /* The feed card is a collapsed header, so it runs tighter: 20px
           top and bottom rather than 24, and a 40/48 floor rather than
           44/52 — about a tenth off a folded card, with no type smaller. */
        tall ? "py-6 min-h-56 sm:min-h-70" : "py-5 min-h-40 sm:min-h-48"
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
      {/* The brand, then what it pays — stacked at the top, the brand in
          the largest type on the poster and the price one step under it.
          Whose campaign it is and what it pays are the two things a
          creator reads first, so they are the first two things on the card,
          in that order. Both wrap rather than clip: the card is
          overflow-hidden, and a long brand name or a wide band at 375px
          must drop to a second line, not lose its last characters. */}
      <div className="relative z-10 min-w-0">
        {logoSvg ? (
          /* Height-led, like the typed name's cap height, and capped in
             width so a long wordmark shrinks to fit the card instead of
             running off it. */
          <span
            role="img"
            aria-label={company}
            className={`block max-w-full text-white [&>svg]:block [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-full ${
              stackedMark
                ? tall
                  ? "h-[4.5rem] sm:h-28"
                  : "h-14 sm:h-[5.5rem]"
                : tall
                  ? "h-9 sm:h-14"
                  : "h-7 sm:h-11"
            }`}
            dangerouslySetInnerHTML={{ __html: logoSvg }}
          />
        ) : (
          <p
            className={`break-words font-display font-semibold uppercase leading-[0.95] tracking-tight text-white ${
              tall ? "text-4xl sm:text-6xl" : "text-3xl sm:text-5xl"
            }`}
          >
            {company}
          </p>
        )}

        {pay &&
          (pay.unit ? (
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span
                className={`font-display font-medium leading-none tracking-tight text-white ${
                  tall ? "text-3xl sm:text-5xl" : "text-2xl sm:text-4xl"
                }`}
              >
                {pay.amount}
              </span>
              <span className="text-[0.6875rem] uppercase tracking-[0.18em] text-white/75 sm:text-xs">
                {pay.unit}
              </span>
            </p>
          ) : (
            /* No unit means this is the brand's own free-text line from
               before the band — a phrase, not a figure. Set quieter so a long
               one wraps instead of shouting a sentence across the poster. */
            <p className="mt-2 text-base leading-snug text-white/85 sm:text-lg">
              {pay.amount}
            </p>
          ))}
      </div>

      {/* Where the vibe line used to be: the call's own title. */}
      <div className={`relative z-10 ${tall ? "mt-8" : "mt-5"}`}>
        {headline && (
          <p
            className={`font-display font-medium leading-[1.1] tracking-tight text-white ${
              tall ? "text-2xl sm:text-4xl" : "text-xl sm:text-2xl"
            }`}
          >
            {headline}
          </p>
        )}
        {(platform || format) && (
          <p className="mt-3 flex flex-wrap items-center gap-2">
            {platform && (
              <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-medium uppercase tracking-[0.14em] text-white sm:text-sm">
                {platform}
              </span>
            )}
            {format && (
              <span className="inline-block rounded-full border border-white/35 px-3 py-1 text-xs uppercase tracking-[0.14em] text-white/90 sm:text-sm">
                {format}
              </span>
            )}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * One card in the feed — collapsed to its poster, expandable in place.
 *
 * Collapsed, a card is the poster (brand, pay, title) plus one line saying the
 * audience it needs, so a feed of ten calls scrolls as ten headers and both
 * deciding numbers are still on screen. Tapping it opens the brief underneath,
 * with one link through to the full call.
 *
 * A native <details>, not state: it works before hydration, needs no client
 * component, and the browser handles keyboard and screen-reader semantics.
 * The poster sits inside <summary>, so the whole header is the toggle and
 * there is exactly one link per card, in the open body.
 */
export function CallCard({
  call,
  href,
  chosenCount = 0,
  /** Set when the call looks like this creator's work — one small mark, not a score. */
  forYou,
  /** Casting's one line on why, read only when they open the card. */
  reason,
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
  platform,
  pay: payOverride,
  children,
}: {
  call: CallCardData;
  href: string;
  chosenCount?: number;
  forYou?: boolean;
  /**
   * WHY it looks like them, in the agent's own line — see runCasting().
   *
   * Set under the mark when the card is open, and deliberately not on the
   * collapsed poster: a feed of cards each explaining itself is a feed of
   * arguments. It is also why no score is ever printed. The mark is a claim a
   * creator can disagree with, and this is the sentence that lets them.
   */
  reason?: string | null;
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
  /** Set when a per-platform price has split this call into a card each. */
  platform?: Platform | null;
  /**
   * What THIS card pays, when a per-platform price has split the call. Left
   * undefined on an ordinary card, which falls back to the call-wide band —
   * `null` is a real answer and means this platform has no figure, so it
   * cannot be collapsed into "no override given".
   */
  pay?: { amount: string; unit: string | null } | null;
  /**
   * Anything to say at the foot of a card that has been opened — today, the
   * memberships, on the public feed.
   *
   * Only in the expanded half, and that is the whole point of the slot. A
   * stranger scrolling the public page is reading campaigns; a block of
   * membership cards under the list answers a question they have not asked
   * yet, and reads as the price of looking. Opening a card IS the question —
   * it is the moment somebody wants the brief — so the answer waits there.
   */
  children?: React.ReactNode;
}) {
  const pay = payOverride !== undefined ? payOverride : payParts(call);
  // With the Pays / Followers row below, the pay is already said in words;
  // the caption keeps format and dates only rather than saying it a third time.
  const meta = requirement
    ? [call.format, call.postingWindow].filter(Boolean).join("  ·  ")
    : callMeta(call);
  const spots = spotsLine(call.spots, chosenCount);
  const closes = closesIn(call.closesAt);

  return (
    <li>
      <details className="group overflow-hidden rounded-[1.75rem] border border-neutral-200 transition-colors hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600">
        <summary className="block cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <Poster
            seed={posterSeed(call)}
            company={call.brandAccount.companyName}
            logoSvg={call.brandAccount.brand?.logoSvg}
            brand={call.brandAccount.brand}
            headline={call.title}
            platform={platform ? platformLabel(platform) : null}
            format={call.format}
            pay={pay}
          />
          {/* The header's own caption: what this viewer most needs to know
              without opening it, and the affordance that it opens. */}
          <div className="flex items-center justify-between gap-4 px-6 py-2.5 sm:px-8">
            <p className="min-w-0 text-sm leading-snug text-neutral-500">
              {standing ? (
                <span className="font-medium uppercase tracking-[0.14em] text-[var(--logo-accent)]">
                  {standing}
                </span>
              ) : requirement ? (
                <>Needs {requirement}</>
              ) : (
                [spots, closes].filter(Boolean).join("  ·  ")
              )}
            </p>
            <span className="flex shrink-0 items-center gap-1.5 text-sm text-neutral-500">
              <span className="group-open:hidden">More</span>
              <span className="hidden group-open:inline">Less</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="h-4 w-4 transition-transform group-open:rotate-180"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
              >
                <path d="M3.5 6l4.5 4.5L12.5 6" />
              </svg>
            </span>
          </div>
        </summary>

        <div className="border-t border-neutral-200 px-6 pb-6 pt-5 sm:px-8 dark:border-neutral-800">
          {(forYou || standing) && (
            <p className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-[var(--logo-accent)] sm:text-sm">
              {standing ?? "Looks like you"}
            </p>
          )}

          {/* The reason, under the mark and in the body's own grey — the mark
              is the accent's job, and a second line in the accent would read
              as a second claim rather than as the first one's evidence. Only
              on a card that is wearing the mark: a line explaining a fit
              nobody asserted is an argument with nobody. */}
          {forYou && reason && !standing && (
            <p className="mb-2 text-base leading-snug text-neutral-500">
              {reason}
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

          <Link href={href} className={arch("primary", "md", "mt-6")}>
            See the call
          </Link>

          {children}
        </div>
      </details>
    </li>
  );
}