import Link from "next/link";
import { after } from "next/server";
import { CreatorNav } from "@/components/CreatorNav";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { looksRelevant } from "@/lib/calls/poster";
import { floorLine, lowestFloor, reachesFloor } from "@/lib/calls/match";
import { byProminence } from "@/lib/calls/prominence";
import {
  byFit,
  byNewest,
  fitBand,
  fitBasis,
  isStale,
  keywordTerms,
  matchesKeyword,
  STRONG,
  type FitBand,
} from "@/lib/calls/fit";
import { fitsFor, refreshFits, signalsFor, type Unjudged } from "@/lib/calls/fits";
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

/* The response does not wait on a model, but the `after()` work that scores
   the unjudged pairs runs inside this route's own budget — and the platform's
   default limit is the same abort that killed "Find brand partners" on
   /creator. Nothing a creator sees is slower for this; see refreshFits(). */
export const maxDuration = 300;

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
 * One column of posters, closest-to-you first, and two controls over it. What
 * this comment said until now was: no filter bar, no tabs, no search, no
 * counts — a creator opening this is deciding whether anything here is worth
 * their week, and every control added to that is a reason to put the phone
 * down. That is still the bar. Two things were judged to clear it, and the
 * reasoning is here rather than in a commit message because the next person to
 * want a control on this page should have to clear the same bar.
 *
 * ONE ORDERING, not a sort menu. "For you" is the default, and it is now a
 * real judgement: Casting (lib/agents/casting.ts) scores how close a brand is
 * to what this creator actually makes, stored on CallFit and read back here,
 * where the old answer was whether the niche and the call happened to share a
 * word — which missed a skincare call for a beauty creator every time. Beside
 * it is one quiet link, "newest first", because a creator who looked yesterday
 * wants what has arrived since and that is the one thing a fit ranking takes
 * away from them. There is no third position: what it pays already breaks
 * every tie inside a band (byFit()), so a "best paid" tab would be a control
 * that changes nothing.
 *
 * ONE KEYWORD BOX, which is a narrowing and not a filter bar. A creator who
 * already knows the word — swimwear, a brand's name — is otherwise reading
 * four posters at a time looking for it. It is a plain text match against what
 * the brand typed (matchesKeyword()) and it deliberately goes nowhere near a
 * model: someone typing "swimwear" wants the word, and a model between them
 * and the word is latency and a surprise.
 *
 * Still not here, and not negotiable: tabs, a count of how many other creators
 * raised a hand, and any score shown as a number. The fit judgement is a
 * sentence a creator can read when they open a card and disagree with — see
 * CallCard's `reason`. A percentage next to a poster would be this app telling
 * somebody how much a brand is going to like them.
 *
 * No model call happens on the way into this page. The feed reads stored
 * judgements and renders; the pairs nothing has judged yet are sent to Casting
 * in `after()`, once the response has gone out. A brand-new call is therefore
 * ordered by the old word match on its first appearance and properly from the
 * next load on — which is the right trade: the page staying fast is worth more
 * than one call being in the right place one load earlier.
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
  const { show, error, q, sort } = await props.searchParams;

  // What they typed, and which way the feed is pointing. "For you" is the
  // default, so the URL only ever carries the other one — a creator who has
  // not touched the toggle has no state to lose.
  const typed = typeof q === "string" ? q.slice(0, 80).trim() : "";
  const terms = keywordTerms(typed);
  const forYouFirst = sort !== "new";

  const now = new Date();

  const [open, mine, fits] = await Promise.all([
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
    // Every fit judgement this creator has, in one read. Scores, not calls:
    // nothing here decides WHICH calls are in the feed, only their order.
    fitsFor(creator.id),
  ]);

  const answered = new Set(mine.map((a) => a.callId));

  // Price matching, in two lines: reachesFloor() compares the top of the
  // brand's band against this creator's floor for that format. The query above
  // stays a plain "what is open" read rather than carrying the comparison,
  // because the floor lives in a Json column and because one definition of
  // "clears the floor" — lib/calls/match.ts — is worth more than a faster
  // query on a feed this size.
  //
  // The keyword goes on before any of this, so the floor footnote below counts
  // what is under their rate AND matches what they typed — a search that says
  // "nothing here" over a note about eleven other calls would be two answers
  // to one question. It narrows the feed only: the hands in "Yours" are theirs
  // and do not come and go with a search box.
  const unanswered = open
    .filter((c) => canSeeCall(c, creator.audience))
    .filter((c) => !answered.has(c.id))
    .filter((c) => matchesKeyword(c, terms));
  const inRange = unanswered.filter((c) => reachesFloor(c, creator.guardrails));
  const underFloor = unanswered.length - inRange.length;
  const floor = lowestFloor(creator.guardrails);

  // How close each call is to what this creator makes, read from CallFit and
  // used only while the judgement is still about them and about this version
  // of the call — isStale(). A pair with nothing current falls back to the
  // word match, which can reach the middle band and never the top.
  //
  // Per CALL, not per card: a call priced on two platforms becomes two cards
  // below, and asking the same question twice about the same two strings would
  // be two rows for one judgement.
  const signals = signalsFor(creator);
  const unjudged: Unjudged[] = [];
  const judged = new Map<string, { band: FitBand; mark: boolean; reason: string | null }>();
  for (const c of inRange) {
    const basis = fitBasis(signals, c);
    const stored = fits.get(c.id);
    const fit = stored && !isStale(stored, basis) ? stored : null;
    const wordMatch = looksRelevant(c, creator.niche);
    judged.set(c.id, {
      band: fitBand(fit, wordMatch),
      // The mark says "this looks like you", and it means whichever of the two
      // answers we actually have: the judgement where there is one, the word
      // match where there is not. Without the second half, a creator's first
      // visit after a new call lands would show them a feed with no marks at
      // all, which is a step back from what the page did before any of this.
      mark: fit ? fit.score >= STRONG : wordMatch,
      reason: fit?.rationale ?? null,
    });
    if (fit == null) unjudged.push({ call: c, basis });
  }

  // Scored after the response, never before it. The batch is capped inside
  // Casting, so the ones most likely to be looked at are sent first — which on
  // this page means the best paid, the same order the feed itself uses.
  if (unjudged.length > 0) {
    unjudged.sort((a, b) => byProminence(a.call, b.call));
    after(() => refreshFits(creator, unjudged));
  }

  // Anything a creator has already answered comes out of the feed entirely and
  // sits in its own section above it.
  // One per card, and a card is now a call-and-platform rather than a call:
  // annotated because the two branches below return different shapes of the
  // same thing and an inferred union of them sorts nothing.
  type FeedCard = {
    call: (typeof inRange)[number];
    /** Which of the three fit bands this call is in — what orders the feed. */
    band: FitBand;
    /** Whether it wears the "looks like you" mark. See the loop above. */
    forYou: boolean;
    /** Casting's one line, or null where nothing has judged this pair yet. */
    reason: string | null;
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
      // Judged once per call, above; both of a split call's cards carry it.
      const fit = judged.get(c.id) ?? { band: 0 as FitBand, mark: false, reason: null };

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
            band: fit.band,
            forYou: fit.mark,
            reason: fit.reason,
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
        band: fit.band,
        forYou: fit.mark,
        reason: fit.reason,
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
    // Answerable first, whichever way the feed is pointing. That one is not a
    // preference and so it is not on the toggle: a call they can act on today
    // outranks a better-matched one they cannot, and both beat nothing.
    //
    // After it, one of two orderings and no third — byFit() is fit band then
    // what it pays, byNewest() is what arrived last. See the header comment
    // for why those two and not a sort menu.
    .sort(
      (a, b) =>
        Number(a.needs != null) - Number(b.needs != null) ||
        (forYouFirst ? byFit(a, b) : byNewest(a, b)),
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

  /**
   * The feed's own URL, carrying whatever the creator has set.
   *
   * Every link on the page goes through this, because the two controls have to
   * survive each other: a creator who typed a word and then asked for four
   * more must not get four more of everything, and one who switched to newest
   * must not be put back by a "show me more". Empty values are left off, so
   * the default state of the page is a clean /creator/calls.
   */
  const feed = (params: Record<string, string | number | undefined>): string => {
    const p = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value) p.set(key, String(value));
    }
    const query = p.toString();
    return query ? `?${query}` : "";
  };
  /** On the URL only when it is not the default. */
  const pointing = forYouFirst ? undefined : "new";

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <CreatorNav current="campaigns" />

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

        {/* The two controls, over the feed and nowhere else on the page — the
            header comment argues for both. The box has no button: one text
            field submits on the key the on-screen keyboard is already
            offering, and a button beside it would be furniture. */}
        <div className={`${mine.length > 0 ? "mt-5" : ""} flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5`}>
          <form action="/creator/calls" className="min-w-0 flex-1">
            {/* Which way the feed is pointing survives a search. */}
            {!forYouFirst && <input type="hidden" name="sort" value="new" />}
            <input
              type="search"
              name="q"
              defaultValue={typed}
              maxLength={80}
              placeholder="A word, or a brand — swimwear, denim, skincare"
              aria-label="Find an open call by word"
              className="w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 text-base leading-snug outline-none transition-colors focus:border-neutral-500 dark:border-neutral-700 dark:focus:border-neutral-400"
            />
          </form>

          {/* One link, not a pair of tabs: it says what the other position is
              rather than making a creator read two labels to find out which
              one they are on. */}
          <Link
            href={`/creator/calls${feed({ q: typed, sort: forYouFirst ? "new" : undefined })}`}
            className="shrink-0 text-base text-neutral-500 underline underline-offset-4"
          >
            {forYouFirst ? "Newest first" : "Closest to you first"}
          </Link>
        </div>

        {/* Said rather than drawn as a chip with an x on it. The page is
            telling them what it has done to their feed, in the same voice as
            the footnotes about their floor. */}
        {terms.length > 0 && shown.length > 0 && (
          <p className="mt-4 text-base leading-snug text-neutral-500">
            Showing the open calls with {typed.includes(" ") ? "those words" : "that word"} in
            them.{" "}
            <Link
              href={`/creator/calls${feed({ sort: pointing })}`}
              className="underline underline-offset-4"
            >
              Show everything
            </Link>
            .
          </p>
        )}

        {shown.length === 0 ? (
          /* A search that matched only calls under their own floor falls
             through to the floor note below, which already counts within the
             search: their rate is the more useful answer of the two. */
          terms.length > 0 && underFloor === 0 ? (
            <p className="mt-4 text-lg leading-snug text-neutral-500">
              Nothing open with that in it.{" "}
              <Link
                href={`/creator/calls${feed({ sort: pointing })}`}
                className="underline underline-offset-4"
              >
                Show everything
              </Link>{" "}
              — or try a plainer word. This searches what the brand wrote, so
              it finds &ldquo;swim&rdquo; in swimwear and nothing in a call
              that never says it.
            </p>
          ) : underFloor > 0 && floor != null ? (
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
          /* A fixed margin now, not one that depends on the "Also open"
             heading: the controls row sits above the list either way. */
          <ul className="mt-6 flex flex-col gap-8">
            {shown.map(({ call, forYou, reason, needs, requirement, platform, pay, both }) => (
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
                reason={reason}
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
              href={`/creator/calls${feed({ q: typed, sort: pointing, show: limit + BATCH })}`}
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
