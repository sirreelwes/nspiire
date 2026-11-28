import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { looksRelevant } from "@/lib/calls/poster";
import { floorLine, lowestFloor, reachesFloor } from "@/lib/calls/match";
import { byProminence } from "@/lib/calls/prominence";
import {
  TIER_LABELS,
  canSeeCall,
  effectiveRequirements,
  platformLabel,
  qualifiedPlatforms,
  requirementsLine,
  shortfalls,
  withPricedPlatforms,
  seesFullBrief,
} from "@/lib/creators/standing";
import { parsePayByPlatform, pricedPlatforms } from "@/lib/calls/band";
import { payPartsForPlatforms } from "@/lib/calls/match";
import type { Platform } from "@/lib/creators/onboarding";

export const dynamic = "force-dynamic";

/**
 * "10,000 on TikTok" — one platform's bar, for a card that is about one
 * platform. requirementsLine() says the whole sentence, every route at once,
 * which on a TikTok card would offer an Instagram way in that this card is
 * not selling.
 */
function followerLine(need: number | undefined, platform: Platform): string | null {
  if (need == null) return null;
  return `${need.toLocaleString("en-US")} on ${platformLabel(platform)}`;
}

/**
 * The feed.
 *
 * One column of posters, newest-and-closest-to-you first, and nothing else on
 * the page. No filter bar, no tabs, no search, no counts — a creator opening
 * this is deciding whether anything here is worth their week, and every
 * control added to that is a reason to put the phone down.
 *
 * Four at a time for the same reason the shortlist is three: a feed that never
 * ends is a feed nobody finishes, and "show me four more" is one tap.
 *
 * What is NOT here is anything paying under the rate this creator set. That is
 * the one filter on the page, it is the creator's own number doing the
 * filtering, and when it hides something the page says so with the number
 * named — a feed that quietly thins out is a feed you can't trust. Hands
 * already raised are never filtered: their own yes outranks it.
 *
 * The other thing NOT here is a call its brand limited to qualified creators,
 * when this creator doesn't meet that call's requirement — canSeeCall(). That
 * is the brand's decision, not a filter of ours, so it is not counted either.
 *
 * A PUBLIC call whose audience requirement this creator does not meet is NOT
 * filtered. It sorts below the ones they can answer and the card says what it
 * is asking for, because the whole promise of membership is that you see the
 * demand — hiding the campaigns you are growing toward would make the product
 * smaller the smaller you are.
 */
const BATCH = 4;

export default async function CreatorCallsPage(props: PageProps<"/creator/calls">) {
  const creator = await requireCreator();
  const { show, error } = await props.searchParams;

  const now = new Date();

  const [open, mine] = await Promise.all([
    prisma.call.findMany({
      where: {
        status: "OPEN",
        OR: [{ closesAt: null }, { closesAt: { gt: now } }],
      },
      include: {
        brandAccount: { select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } } },
        brief: { select: { artistName: true, trackUrl: true } },
        // Chosen hands only: the spots line says what is left, never how many
        // other creators are competing for it.
        _count: { select: { applications: { where: { status: "CHOSEN" } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // What this creator has already done. Loaded separately so the feed query
    // stays a plain "what is open" read.
    prisma.callApplication.findMany({
      where: { creatorId: creator.id, status: { in: ["RAISED", "CHOSEN"] } },
      include: {
        call: {
          include: {
            brandAccount: { select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } } },
            brief: { select: { artistName: true, trackUrl: true } },
            _count: { select: { applications: { where: { status: "CHOSEN" } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const answered = new Set(mine.map((a) => a.callId));

  // Price matching, in two lines: reachesFloor() compares the top of the
  // brand's band against this creator's floor for that format. The query above
  // stays a plain "what is open" read rather than carrying the comparison,
  // because the floor lives in a Json column and because one definition of
  // "clears the floor" — lib/calls/match.ts — is worth more than a faster
  // query on a feed this size.
  const unanswered = open
    .filter((c) => canSeeCall(c, creator.audience))
    .filter((c) => !answered.has(c.id));
  const inRange = unanswered.filter((c) => reachesFloor(c, creator.guardrails));
  const underFloor = unanswered.length - inRange.length;
  const floor = lowestFloor(creator.guardrails);

  // Relevance decides the ORDER only, and it is a word match on the niche —
  // see looksRelevant(). Anything a creator has already answered comes out of
  // the feed entirely and sits in its own section above it.
  // One per card, and a card is now a call-and-platform rather than a call:
  // annotated because the two branches below return different shapes of the
  // same thing and an inferred union of them sorts nothing.
  type FeedCard = {
    call: (typeof inRange)[number];
    forYou: boolean;
    needs: string | null;
    /**
     * True when what is in the way is the reading rather than the audience.
     * Carried rather than re-derived from the copy: the footnote below counts
     * these separately, and matching on a sentence would make that count
     * break the first time the sentence was reworded.
     */
    reading: boolean;
    /** What this call asks for, printed on every card whether or not the
     *  viewer clears it — `needs` is the separate, quieter mark that says
     *  THIS viewer is under it. */
    requirement: string | null;
    platform: Platform | null;
    pay?: { amount: string; unit: string | null } | null;
    both: string | null;
  };

  const fresh: FeedCard[] = inRange
    .flatMap((c): FeedCard[] => {
      const priced = parsePayByPlatform(c.payByPlatform);
      const offered = pricedPlatforms(priced);
      const requirements = withPricedPlatforms(
        effectiveRequirements(c.requirements),
        offered,
      );
      const short = shortfalls(requirements, creator.audience);
      const qualified = qualifiedPlatforms(requirements, creator.audience);
      const forYou = looksRelevant(c, creator.niche);

      // What stands between them and this call, said the way they need to
      // hear it. Where their own figures clear a route the brand offered,
      // what is in the way is the reading rather than the audience — and
      // printing a requirement line at a creator who already meets it on
      // their own numbers is how a feed reads as a wall.
      const unreadAnywhere = short.some((s) => s.kind === "unchecked");
      const needsAnywhere =
        short.length === 0
          ? null
          : unreadAnywhere
            ? "your TikTok connected"
            : requirementsLine(requirements);

      // A call that prices nothing per platform is one card, exactly as it
      // has always been.
      if (offered.length === 0) {
        return [
          {
            call: c,
            forYou,
            requirement: requirementsLine(requirements),
            needs: needsAnywhere,
            reading: needsAnywhere != null && unreadAnywhere,
            platform: null,
            pay: undefined,
            both: null,
          },
        ];
      }

      // Priced per platform: one card each. The brand is buying a TikTok post
      // and an Instagram post at two different prices, and one card carrying
      // both numbers is a card that reads as neither.
      const takesBoth =
        qualified.length > 1
          ? payPartsForPlatforms(c, priced, qualified)
          : null;

      return offered.map((platform) => ({
        call: c,
        forYou,
        requirement: requirementsLine(requirements),
        platform,
        reading:
          !qualified.includes(platform) &&
          short.some((s) => s.kind === "unchecked" && s.platform === platform),
        pay: payPartsForPlatforms(c, priced, [platform]),
        // The pair, named on both cards: a creator who clears two of them
        // should not have to find that out by opening one and reading down.
        both:
          takesBoth && qualified.includes(platform)
            ? `Both platforms: ${takesBoth.amount} ${takesBoth.unit ?? ""}`.trim()
            : null,
        // Per platform now, because answering is per platform. Qualifying
        // somewhere else is no help on this card.
        needs: qualified.includes(platform)
          ? null
          : short.some((s) => s.kind === "unchecked" && s.platform === platform)
            ? `your ${platformLabel(platform)} connected`
            : followerLine(requirements.minFollowers[platform], platform) ??
              needsAnywhere,
      }));
    })
    // Answerable first, THEN relevance, then prominence — what it pays.
    // A call they can act on today outranks a better-matched one they cannot,
    // and both beat nothing.
    .sort(
      (a, b) =>
        Number(a.needs != null) - Number(b.needs != null) ||
        Number(b.forYou) - Number(a.forYou) ||
        byProminence(a.call, b.call),
    );

  const outOfReach = fresh.filter((f) => f.needs != null).length;
  // Of those, the ones held up by an unread account rather than by their
  // size. They need the opposite sentence — connect, not grow — and telling
  // a creator their audience is too small when it is 925,000 and simply
  // unchecked is the worst thing this feed could say.
  const unread = fresh.filter((f) => f.needs != null && f.reading).length;

  const requested = Number(typeof show === "string" ? show : BATCH);
  const limit = Math.min(
    fresh.length,
    Math.max(
      BATCH,
      Number.isFinite(requested) ? Math.ceil(requested / BATCH) * BATCH : BATCH,
    ),
  );
  const shown = fresh.slice(0, limit);
  const remaining = fresh.length - shown.length;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/creator" className="text-base underline underline-offset-4">
          Your account
        </Link>
      </header>

      <div className="rule-accent" />
      <h1 className="mt-6 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Open calls
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        Brands saying what they&apos;re looking for. Pick the ones you want to
        be part of — nobody can reach you unless you raise your hand.
      </p>

      {/* Free reads the headline of each call and not the brief, so it
          says so once at the top rather than on every card. */}
      {!seesFullBrief(creator.tier) && (
        <div className="mt-6 rounded-xl border border-[var(--logo-accent)] px-5 py-4 text-base leading-snug">
          <p>
            You&apos;re on {TIER_LABELS[creator.tier]}: you can browse every
            public call and what it pays.{" "}
            <Link
              href="/creator/membership"
              className="underline underline-offset-4"
            >
              Upgrade to see full briefs and raise your hand
            </Link>
            .
          </p>
        </div>
      )}

      {error === "closed" && (
        <p className="mt-6 rounded-xl border border-neutral-200 px-5 py-4 text-base leading-snug text-neutral-500 dark:border-neutral-800">
          That one closed before you got to it. Sorry — here&apos;s what&apos;s
          still open.
        </p>
      )}

      {mine.length > 0 && (
        <section className="mt-12">
          <h2 className="text-sm font-medium uppercase tracking-[0.16em] text-neutral-400">
            Yours
          </h2>
          <ul className="mt-4 flex flex-col gap-8">
            {mine.map((a) => (
              <CallCard
                key={a.id}
                call={a.call}
                href={`/creator/calls/${a.callId}`}
                chosenCount={a.call._count.applications}
                standing={
                  a.status === "CHOSEN" ? "You're in" : "Your hand is up"
                }
              />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12">
        {mine.length > 0 && (
          <h2 className="text-sm font-medium uppercase tracking-[0.16em] text-neutral-400">
            Also open
          </h2>
        )}
        {shown.length === 0 ? (
          underFloor > 0 && floor != null ? (
            <p className="mt-4 text-lg leading-snug text-neutral-500">
              Nothing open at your rate. There {underFloor === 1 ? "is" : "are"}{" "}
              {underFloor} {underFloor === 1 ? "call" : "calls"} open paying
              under {floorLine(floor)}, which is the floor you set — you can
              change it on{" "}
              <Link href="/creator" className="underline underline-offset-4">
                your account
              </Link>
              . Nspiire is still going out and finding brands for you either
              way.
            </p>
          ) : (
            <p className="mt-4 text-lg leading-snug text-neutral-500">
              Nothing open right now. New calls land here as they come in,
              and Nspiire is still going out and finding brands for you in the
              meantime.
            </p>
          )
        ) : (
          <ul className={`${mine.length > 0 ? "mt-4" : ""} flex flex-col gap-8`}>
            {shown.map(({ call, forYou, needs, requirement, platform, pay, both }) => (
              <CallCard
                key={platform ? `${call.id}-${platform}` : call.id}
                call={call}
                /* The platform rides in the link so the call opens with that
                   card's platform already ticked — the creator tapped a
                   TikTok poster and should not have to say so twice. */
                href={
                  platform
                    ? `/creator/calls/${call.id}?platform=${platform}`
                    : `/creator/calls/${call.id}`
                }
                chosenCount={call._count.applications}
                forYou={forYou}
                needs={needs}
                platform={platform}
                pay={pay}
                standing={both}
                requirement={requirement}
                qualifiedOnly={call.visibility === "QUALIFIED"}
              />
            ))}
          </ul>
        )}

        {remaining > 0 && (
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              href={`/creator/calls?show=${limit + BATCH}`}
              className={arch("secondary", "md")}
            >
              Show me {Math.min(BATCH, remaining)} more
            </Link>
            <span className="text-base text-neutral-500">
              {remaining} more open.
            </span>
          </div>
        )}

        {/* The audience note, next to the money one. Counted rather than
            hidden: these calls are in the feed above, marked, and this says
            what the mark means in one place. */}
        {shown.length > 0 && outOfReach > 0 && (
          <p className="mt-8 text-base leading-snug text-neutral-500">
            {unread === outOfReach ? (
              <>
                {outOfReach} of these{" "}
                {outOfReach === 1 ? "is waiting" : "are waiting"} on a figure
                read off the platform — nothing to do with the size of your
                audience.{" "}
                {/* A plain <a>: this GET mints a CSRF state and sets a cookie,
                    and Link would fire it on hover. */}
                <a
                  href="/api/tiktok/connect"
                  className="underline underline-offset-4"
                >
                  Connect TikTok
                </a>{" "}
                and it gets checked.
              </>
            ) : (
              <>
                {outOfReach} of these{" "}
                {outOfReach === 1 ? "asks for an audience" : "ask for audiences"}{" "}
                bigger than what&apos;s on your account. You can still read them
                — and if your numbers are out of date, they&apos;re on{" "}
                <Link href="/creator" className="underline underline-offset-4">
                  your account
                </Link>
                .
                {unread > 0 && (
                  <>
                    {" "}
                    {unread} of them{" "}
                    {unread === 1 ? "is only" : "are only"} waiting on your
                    account being connected.
                  </>
                )}
              </>
            )}
          </p>
        )}

        {/* Said plainly, with the number, because the alternative is a creator
            wondering why the feed is thin. Their own floor, their own call. */}
        {shown.length > 0 && underFloor > 0 && floor != null && (
          <p className="mt-8 text-base leading-snug text-neutral-500">
            {underFloor} more {underFloor === 1 ? "call is" : "calls are"} open
            under {floorLine(floor)} — the floor you set, which you can change
            on{" "}
            <Link href="/creator" className="underline underline-offset-4">
              your account
            </Link>
            .
          </p>
        )}
      </section>
    </main>
  );
}
