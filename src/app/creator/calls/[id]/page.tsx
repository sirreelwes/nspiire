import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { Poster } from "@/components/CallPoster";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { closesIn, isClosed, posterSeed, spotsLine } from "@/lib/calls/poster";
import {
  floorFor,
  floorLine,
  payParts,
  reachesFloor,
} from "@/lib/calls/match";
import { lookbookHost, normalizeLookbookUrl } from "@/lib/calls/lookbook";
import {
  asPlatform,
  MEMBERSHIP_CONTACT,
  TIER_LABELS,
  canSeeCall,
  effectiveRequirements,
  membershipPrice,
  platformLabel,
  qualifiedPlatforms,
  requirementsLine,
  seesFullBrief,
  shortfalls,
  withPricedPlatforms,
} from "@/lib/creators/standing";
import { parsePayByPlatform, payBand, pricedPlatforms } from "@/lib/calls/band";
import { payPartsForPlatforms } from "@/lib/calls/match";
import { PlatformPicker, type PlatformOption } from "./platform-picker";
import { raiseHand, withdrawHand } from "../actions";

export const dynamic = "force-dynamic";

/**
 * One call, at full size.
 *
 * Read like a page from a magazine: the poster, the headline, what they want,
 * then the facts as a short list — and one decision at the bottom. Nothing on
 * this page is a form the creator has to fill in; the note is optional,
 * because a hand raised without a speech attached is still an answer.
 */
export default async function CreatorCallPage(props: PageProps<"/creator/calls/[id]">) {
  const creator = await requireCreator();
  const { id } = await props.params;
  const { raised, platform: wanted, error } = await props.searchParams;

  const call = await prisma.call.findUnique({
    where: { id },
    include: {
      brandAccount: { select: { companyName: true, website: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } } },
      brief: { select: { artistName: true, trackUrl: true, mood: true } },
      _count: { select: { applications: { where: { status: "CHOSEN" } } } },
      // This creator's own hand, and only theirs.
      applications: {
        where: { creatorId: creator.id },
        select: { status: true, note: true, platforms: true },
      },
    },
  });

  // A call that was never published, or was turned down in review, does not
  // exist as far as a creator is concerned.
  if (!call || call.status === "PENDING" || call.status === "DECLINED") notFound();

  const mine = call.applications[0] ?? null;

  // A call its brand limited to qualified creators is a 404 to anyone under
  // its requirement — the same answer as a call that doesn't exist, so the
  // URL can't be used to read it. Unless they already have a hand on it:
  // their own application never disappears from under them.
  if (mine == null && !canSeeCall(call, creator.audience)) notFound();

  // Free reads the headline; Paid and Pro read the brief. A creator with a
  // hand already on the call reads it whatever they are on now — they put
  // themselves forward for this work and must be able to see what it is.
  const full = seesFullBrief(creator.tier) || mine != null;
  const closed = isClosed(call);
  const spots = spotsLine(call.spots, call._count.applications);
  const closes = closesIn(call.closesAt);

  // Re-read on the way out, not just on the way in. The column predates this
  // check, an operator can edit a row by hand, and the cost of being wrong is
  // a script URL in an href a creator clicks — so the stored string is never
  // trusted simply because it is stored.
  const lookbook = normalizeLookbookUrl(call.lookbookUrl);

  // A call under this creator's floor is kept out of their FEED, not out of
  // their reach: they may have the link from anywhere, and refusing to show
  // them a job they might want would be this app overruling the person whose
  // rate it is. So the page says what it pays, says it is under their number,
  // and leaves the hand to them.
  const underFloor = !reachesFloor(call, creator.guardrails);
  const floor = underFloor ? floorFor(creator.guardrails, call.format) : null;

  // The audience this campaign asked for, and where this creator falls short
  // of it. Empty means they can raise a hand. This is the one thing on the
  // page that can take the form away — being short does NOT take the call
  // away, for the same reason the floor doesn't: they are allowed to read
  // what they can't have yet and go and grow into it.
  // What this call prices per platform, and therefore what it is asking for:
  // a priced platform with no follower bar of its own picks up the house
  // floor, or the price would sit over a button nobody can press. See
  // withPricedPlatforms().
  const priced = parsePayByPlatform(call.payByPlatform);
  const offered = pricedPlatforms(priced);
  const requirements = withPricedPlatforms(
    effectiveRequirements(call.requirements),
    offered,
  );
  const short = shortfalls(requirements, creator.audience);

  // Which platforms this creator may actually answer on. Verified rows only —
  // the same rule as the membership line, for the same reason: this one puts
  // money on the table.
  const qualified = qualifiedPlatforms(requirements, creator.audience);

  // The card they tapped to get here, pre-ticked. Ignored unless they qualify
  // on it, so a hand-typed query param cannot tick a box the page would not
  // have offered.
  const tapped = asPlatform(typeof wanted === "string" ? wanted : null);
  const preselected =
    tapped && qualified.includes(tapped)
      ? [tapped]
      : qualified.length === 1
        ? qualified
        : [];

  const options: PlatformOption[] = offered.map((platform) => ({
    platform,
    label: platformLabel(platform),
    blocked: qualified.includes(platform)
      ? null
      : short.some((s) => s.kind === "unchecked" && s.platform === platform)
        ? `Connect ${platformLabel(platform)} and this one can be read.`
        : `Under what ${call.brandAccount.companyName} asked for here.`,
  }));

  // ONE unchecked route is enough to make "connect" the sentence instead of
  // "grow". The requirements are ANY-of, so a route their own figure clears
  // is a route that opens this call the moment somebody reads the account —
  // and the house line asks about two platforms, so the single-platform
  // creator who is the common case here always misses the other one as well.
  // Those misses are left out of the list entirely: telling a creator with
  // 925,000 claimed TikTok followers that they have no Instagram account is
  // the page arguing with them about something that is not in the way.
  const unchecked = short.filter((s) => s.kind === "unchecked");
  const needsReading = unchecked.length > 0;
  const listed = needsReading ? unchecked : short;

  // No "It pays" row: the figure is on the poster above, set large. Saying it
  // again in a grey definition list is how it got easy to miss in the first
  // place.
  const facts: [string, string][] = !full
    ? [["Followers needed", requirementsLine(requirements)]]
    : [
    ...(call.format ? ([["Format", call.format]] as [string, string][]) : []),
    ...(call.postingWindow
      ? ([["When", call.postingWindow]] as [string, string][])
      : []),
    ...(spots ? ([["Spots", spots]] as [string, string][]) : []),
    // What it takes to answer, said in the facts and not only in the refusal.
    // A creator who clears it should still see what the brand asked for.
    ["Followers needed", requirementsLine(requirements)],
  ];

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/creator/calls" className="text-base underline underline-offset-4">
          Open calls
        </Link>
      </header>

      <div className="overflow-hidden rounded-[1.75rem] border border-neutral-200 dark:border-neutral-800">
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          logoSvg={call.brandAccount.brand?.logoSvg}
          brand={call.brandAccount.brand}
          headline={call.title}
          format={call.format}
          /* The platform they tapped, priced as that card priced it. Without
             this the poster would answer a TikTok card with the call-wide
             band, which on a call that prices platforms apart is a different
             number from the one they just read. */
          pay={
            tapped && offered.includes(tapped)
              ? payPartsForPlatforms(call, priced, [tapped])
              : payParts(call)
          }
          tall
        />
      </div>

      <h1 className="sr-only">
        {call.title}
      </h1>

      {!closed && closes && (
        <p className="mt-3 text-base uppercase tracking-[0.14em] text-[var(--logo-accent)]">
          {closes}
        </p>
      )}

      <p className="mt-6 text-xl leading-snug text-neutral-700 dark:text-neutral-200 sm:text-2xl">
        {call.looking}
      </p>

      {full && call.deliverables && (
        <p className="mt-5 text-lg leading-snug text-neutral-500">
          {call.deliverables}
        </p>
      )}

      {/* The pictures, for anything with a product in it. Set at the size of
          the brief rather than tucked into the facts list, because for a
          clothing call this IS the brief — and it is what the work gets
          reviewed against, so a creator should open it before deciding. The
          host is named: a creator should see where a link goes before they
          follow it out of the app. */}
      {full && lookbook && (
        <p className="mt-5 text-lg leading-snug text-neutral-500">
          See the pieces at{" "}
          <a
            href={lookbook}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            {lookbookHost(lookbook) ?? "the brand's lookbook"}
          </a>
          .
        </p>
      )}

      {full && call.brief && (
        <p className="mt-5 text-lg leading-snug text-neutral-500">
          The song is {call.brief.artistName}&apos;s
          {call.brief.mood ? ` — “${call.brief.mood}”` : ""}.{" "}
          <a
            href={call.brief.trackUrl}
            className="underline underline-offset-4"
            rel="noreferrer"
          >
            Have a listen
          </a>
          .
        </p>
      )}

      {facts.length > 0 && (
        <dl className="mt-10 grid gap-x-6 gap-y-6 border-t border-neutral-200 pt-8 sm:grid-cols-2 dark:border-neutral-800">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm uppercase tracking-[0.14em] text-neutral-400">
                {k}
              </dt>
              <dd className="mt-1 font-display text-xl font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {floor != null && !closed && mine == null && (
        <p className="mt-8 rounded-xl border border-neutral-200 px-5 py-4 text-base leading-snug text-neutral-500 dark:border-neutral-800">
          This one pays under {floorLine(floor)}, which is the rate you set
          as the one you won&apos;t go under — so it isn&apos;t in your feed. Nothing stops
          you putting your hand up for it if you want it.
        </p>
      )}

      {/* The decision. One of four states, and only one is a form. */}
      <section className="mt-12">
        {mine?.status === "CHOSEN" ? (
          <div className="rounded-2xl border border-neutral-200 px-6 py-6 dark:border-neutral-800">
            <p className="font-display text-2xl font-medium">You&apos;re in.</p>
            <p className="mt-2 text-lg leading-snug text-neutral-500">
              {call.brandAccount.companyName} picked you. The terms come to
              you before anything is agreed — you still approve the money.
            </p>
          </div>
        ) : mine?.status === "PASSED" ? (
          <p className="text-lg leading-snug text-neutral-500">
            They went another way on this one. It happens, and it says nothing
            about the next one.
          </p>
        ) : closed ? (
          <p className="text-lg leading-snug text-neutral-500">
            This call has closed.{" "}
            <Link href="/creator/calls" className="underline underline-offset-4">
              See what else is open
            </Link>
            .
          </p>
        ) : mine?.status === "RAISED" ? (
          <div className="rounded-2xl border border-neutral-200 px-6 py-6 dark:border-neutral-800">
            <p className="font-display text-2xl font-medium">Your hand is up.</p>
            {/* Which posts they signed up to make, and for how much, said
                back to them. A creator who ticked both platforms is owed the
                total they ticked rather than having to add it up again. */}
            {mine.platforms.length > 0 &&
              (() => {
                const parts = payPartsForPlatforms(call, priced, mine.platforms);
                const names = mine.platforms.map(platformLabel).join(" and ");
                return (
                  <p className="mt-2 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
                    On {names}
                    {parts
                      ? ` — ${parts.amount}${parts.unit ? ` ${parts.unit}` : ""}`
                      : ""}
                    .
                  </p>
                );
              })()}
            {raised && (
              <p className="mt-2 text-lg leading-snug text-neutral-500">
                {call.brandAccount.companyName} can see you put yourself
                forward. You&apos;ll hear the moment they answer.
              </p>
            )}
            {mine.note && (
              <p className="mt-3 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                You said: &ldquo;{mine.note}&rdquo;
              </p>
            )}
            <form action={withdrawHand} className="mt-4">
              <input type="hidden" name="callId" value={call.id} />
              <button
                type="submit"
                className="text-base text-neutral-500 underline underline-offset-4"
              >
                Take it back down
              </button>
            </form>
          </div>
        ) : short.length > 0 ? (
          /* Short of what the brand asked for. No button, and no pretending
             the button would have worked — what it wants and what they have,
             in that order, and nothing about being declined. They are a
             member in good standing who is not this campaign's creator yet. */
          <div className="rounded-2xl border border-neutral-200 px-6 py-6 dark:border-neutral-800">
            <p className="font-display text-2xl font-medium">
              {needsReading ? "One step and you're in." : "Not this one yet."}
            </p>
            <p className="mt-2 text-lg leading-snug text-neutral-500">
              {call.brandAccount.companyName} is asking for{" "}
              {requirementsLine(requirements)}.
            </p>
            <ul className="mt-4 flex flex-col gap-1">
              {listed.map((s) =>
                s.kind === "unchecked" ? (
                  <li key={s.platform} className="text-base text-neutral-500">
                    {platformLabel(s.platform)}:{" "}
                    {s.claimed.toLocaleString("en-US")} on file, over the{" "}
                    {s.need.toLocaleString("en-US")} asked — but your own
                    figure, not read from {platformLabel(s.platform)} yet
                  </li>
                ) : s.kind === "views" ? (
                  <li key="views" className="text-base text-neutral-500">
                    Average views:{" "}
                    {s.have == null
                      ? "nothing sampled yet"
                      : s.have.toLocaleString("en-US")}{" "}
                    of {s.need.toLocaleString("en-US")}
                  </li>
                ) : (
                  <li key={s.platform} className="text-base text-neutral-500">
                    {platformLabel(s.platform)}:{" "}
                    {s.have == null
                      ? "no account on file"
                      : `${s.have.toLocaleString("en-US")} followers`}{" "}
                    of {s.need.toLocaleString("en-US")}
                  </li>
                ),
              )}
            </ul>
            <p className="mt-4 text-base leading-snug text-neutral-500">
              {needsReading ? (
                <>
                  Your own figures clear this one. What is missing is the
                  reading: connect TikTok and your follower count and your
                  last posts come from the platform itself. A brand only counts
                  what the platform says — which is also what stops somebody
                  answering this call over you with a number they typed.
                </>
              ) : (
                <>
                  Nothing here is closed to you — you read every open call, and
                  the numbers on your account are what move this. Connecting an
                  account is how those numbers change: a figure read off the
                  platform is the only kind these bars count.
                  {short.some((s) => s.kind === "views") && (
                    <>
                      {" "}
                      The views line is the one that doesn&apos;t care how many
                      followers you have: connect TikTok and what your posts
                      actually do gets read too.
                    </>
                  )}
                </>
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              {/* A plain <a>, not <Link>: this GET mints a CSRF state and sets
                  a cookie, and Link would fire it off on hover. */}
              <a
                href="/api/tiktok/connect"
                className={arch(needsReading ? "primary" : "secondary", "md")}
              >
                Connect TikTok
              </a>
              <Link href="/creator/calls" className={arch("secondary", "md")}>
                See what else is open
              </Link>
            </div>
          </div>
        ) : !full ? (
          /* Free, and the audience is there. What paying gets them on THIS
             call, said against this call — the brief and the hand — rather
             than a generic pricing table. */
          <div className="rounded-2xl border border-[var(--logo-accent)] px-6 py-6">
            <p className="font-display text-2xl font-medium">
              Upgrade to see the full brief.
            </p>
            <p className="mt-2 text-lg leading-snug text-neutral-500">
              You&apos;re on {TIER_LABELS[creator.tier]}, which shows the
              headline, the pay and the audience. Paid ({membershipPrice()} a
              month) shows what {call.brandAccount.companyName} needs from you, the
              dates and the spots — and lets you put your hand up for it.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/creator/membership" className={arch("primary", "md")}>
                See memberships
              </Link>
            </div>
            <p className="mt-4 text-sm text-neutral-500">
              Questions: {MEMBERSHIP_CONTACT}
            </p>
          </div>
        ) : (
          <form action={raiseHand}>
            <input type="hidden" name="callId" value={call.id} />

            {options.length > 0 && (
              <div className="mb-6">
                <PlatformPicker
                  options={options}
                  pay={priced}
                  callWide={payBand(call)}
                  payRange={call.payRange}
                  preselected={preselected}
                />
                {error === "platform" && (
                  <p className="mt-3 text-base leading-snug text-amber-700 dark:text-amber-500">
                    Say where you&apos;d post it and your hand goes up —
                    nothing was sent.
                  </p>
                )}
              </div>
            )}

            <label className="flex flex-col gap-2">
              <span className="text-sm uppercase tracking-[0.14em] text-neutral-400">
                Anything you want to say
              </span>
              <textarea
                name="note"
                rows={3}
                maxLength={1000}
                placeholder="Optional. One line about why this is yours."
                className="w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 text-base leading-snug outline-none transition-colors focus:border-neutral-500 dark:border-neutral-700 dark:focus:border-neutral-400"
              />
            </label>
            <div className="mt-6">
              <SubmitButton size="lg" pending="Putting your hand up…">
                I want this one
              </SubmitButton>
            </div>
            {/* Said plainly, next to the button that does it. This is the
                consent event for this call, and a creator should know exactly
                what it hands over. */}
            <p className="mt-4 text-base leading-snug text-neutral-500">
              This shows {call.brandAccount.companyName} your name, your handle
              and your audience numbers, and whatever you wrote above. Not your
              rates and not your email. They can&apos;t reach you unless they
              pick you — and you can take your hand back down any time before
              they do.
            </p>
          </form>
        )}
      </section>

      {(mine?.status === "CHOSEN" || mine?.status === "PASSED" || closed) && (
        <div className="mt-10">
          <Link href="/creator/calls" className={arch("secondary", "md")}>
            Back to open calls
          </Link>
        </div>
      )}
    </main>
  );
}
