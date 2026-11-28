import Link from "next/link";
import { notFound } from "next/navigation";
import { ConsoleHeader } from "@/components/BrandMark";
import { Poster } from "@/components/CallPoster";
import { ConsoleSubmit, OUTLINE } from "@/components/Console";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { formatCount, formatRate, parseMetrics } from "@/lib/creators/metrics";
import { accountIsProven, provenFirst } from "@/lib/tiktok/identity";
import { callMeta, closesIn, posterSeed, spotsLine } from "@/lib/calls/poster";
import { payLine, payParts, payPartsForPlatforms } from "@/lib/calls/match";
import { parsePayByPlatform, payBand, payForPlatforms } from "@/lib/calls/band";
import { platformLabel } from "@/lib/creators/standing";
import type { Platform } from "@/lib/creators/onboarding";
import { lookbookHost, normalizeLookbookUrl } from "@/lib/calls/lookbook";
import {
  effectiveRequirements,
  requirementsLine,
} from "@/lib/creators/standing";
import { formatMoney } from "@/lib/deals/terms";
import {
  type CastMember,
  type Tier,
  TIER_LABEL,
  TIER_NOTE,
  costPerThousand,
  mixLine,
  mixOf,
  projectReach,
  reachLine,
  runningAheadLine,
  spendLine,
  spendOf,
  suggestOffer,
  targetMix,
  tierOf,
  unplaced,
} from "@/lib/calls/reach";
import { chooseApplicant, closeCall, passApplicant } from "../actions";

export const dynamic = "force-dynamic";

/**
 * One call: the hands that went up, what taking them reaches, and what it
 * costs.
 *
 * This is where a campaign is actually cast, so it is three things on one
 * page — the call itself, the arithmetic, and the picking — and the order is
 * the order the decision happens in. A brand reads the money and the reach,
 * looks at the mix it has so far, and then takes the next creator at a price.
 * Splitting the numbers onto an analytics tab would mean choosing people with
 * the budget on another screen.
 *
 * What a brand sees about a creator here is what the roster shows: who they
 * are and how their audience performs, never a rate card and never an email
 * address. Raising a hand is the creator volunteering their profile and their
 * note to this call — it is not a channel, and choosing them is what makes it
 * one.
 *
 * Every projected figure on this page is labelled as projected, carries the
 * number of creators it could speak for, and says when the underlying posts
 * were measured. The brand is committing money against these numbers; a round
 * confident total with no provenance would be the most expensive piece of
 * copy in the product.
 */
export default async function BrandCallPage(
  props: PageProps<"/brand/calls/[id]">,
) {
  const account = await requireBrandAccount();
  const { id } = await props.params;
  const { posted, saved } = await props.searchParams;

  const call = await prisma.call.findFirst({
    // Scoped on the session's account, not just the id — a call id in the URL
    // must not open somebody else's applicants.
    where: { id, brandAccountId: account.id },
    include: {
      brandAccount: {
        select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } },
      },
      brief: { select: { artistName: true, trackUrl: true } },
      applications: {
        include: { creator: { include: { socials: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!call) notFound();

  const raised = call.applications.filter((a) => a.status === "RAISED");
  const chosen = call.applications.filter((a) => a.status === "CHOSEN");
  const spots = spotsLine(call.spots, chosen.length);
  const closes = closesIn(call.closesAt);
  const meta = callMeta(call);
  // Never trusted straight out of the column — see the creator page.
  const lookbook = normalizeLookbookUrl(call.lookbookUrl);

  // What this call asks of a creator before they can raise a hand. Shown
  // because a brand that set it in the composer should be able to read it
  // back without opening the editor — and because it is the answer to "why
  // is nobody answering this".
  const wants = requirementsLine(effectiveRequirements(call.requirements));

  /* --- the arithmetic ------------------------------------------------- */

  const cast = chosen.map(castMember);
  const waiting = raised.map(castMember);

  const spend = spendOf(call.budgetCents, cast);
  const reach = projectReach(cast);
  // What taking everybody who has answered would come to. The useful second
  // number: it says whether the hands currently up can fill this campaign at
  // all, which is the question behind "do I keep it open".
  const reachIfAll = projectReach([...cast, ...waiting]);
  const cpm = costPerThousand(spend.committedCents, reach.views);

  const target = targetMix(call.spots);
  const have = mixOf(cast);
  // Whether there is a band to suggest from at all. The figure itself is
  // per-creator, because where in the band they sit depends on their size.
  const suggesting = suggestOffer(call, spend, "CLIMBING") != null;

  // What this call pays per platform, if it does. A hand names the platforms
  // it is for, so the figure in the offer box has to be the figure that hand
  // was raised against — the band for those platforms added up, not the
  // call-wide one. Prefilling the single-post rate for somebody who signed up
  // to make two posts is the brand underpaying by exactly one post.
  const priced = parsePayByPlatform(call.payByPlatform);
  const callWide = payBand(call);
  const forHand = (platforms: Platform[]) => {
    const band = payForPlatforms(priced, callWide, platforms);
    return {
      payMinCents: band?.minCents ?? null,
      payMaxCents: band?.maxCents ?? null,
    };
  };
  /** "TikTok and Instagram — $2,000 for both posts", or null. */
  const handLine = (platforms: Platform[]): string | null => {
    if (platforms.length === 0) return null;
    const names = platforms.map(platformLabel);
    const said =
      names.length === 1
        ? names[0]
        : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    const parts = payPartsForPlatforms(call, priced, platforms);
    return parts
      ? `${said} — ${parts.amount}${parts.unit ? ` ${parts.unit}` : ""}`
      : said;
  };

  return (
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:py-12">
      <ConsoleHeader
        className="mb-10"
        name={call.brandAccount.companyName}
        svg={call.brandAccount.brand?.logoSvg}
        markHref="/brand"
        right={
          <Link
            href="/brand/calls"
            className="text-sm text-[var(--ink-soft)] underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
          >
            Your calls
          </Link>
        }
      />

      {posted && (
        <p className="mb-8 rounded-xl border border-[var(--sand)] bg-[var(--cream)] px-5 py-4 text-base leading-snug">
          {call.status === "OPEN"
            ? "It's out. Hands show up here as they go up."
            : "Got it. We read the first one before it goes out — you'll hear today."}
        </p>
      )}
      {saved && (
        <p className="mb-8 rounded-xl border border-[var(--sand)] bg-[var(--cream)] px-5 py-4 text-base leading-snug">
          {call.status === "OPEN"
            ? "Saved. The creators looking at it see the new version now."
            : call.status === "PENDING"
              ? "Saved. We'll read it again and come back to you."
              : "Saved."}
        </p>
      )}

      <div className="overflow-hidden rounded-[1.75rem] border border-[var(--line)]">
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          logoSvg={call.brandAccount.brand?.logoSvg}
          brand={call.brandAccount.brand}
          headline={call.title}
          format={call.format}
          pay={payParts(call)}
          tall
        />
        <div className="px-6 py-7 sm:px-8">
          <h1 className="sr-only">
            {call.title}
          </h1>
          <p className="mt-4 text-lg leading-snug text-[var(--ink)]">
            {call.looking}
          </p>
          {call.deliverables && (
            <p className="mt-3 text-base leading-snug text-[var(--ink-soft)]">
              {call.deliverables}
            </p>
          )}
          {lookbook && (
            <p className="mt-3 text-base leading-snug text-[var(--ink-soft)]">
              Creators see the pieces at{" "}
              <a
                href={lookbook}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4"
              >
                {lookbookHost(lookbook) ?? "your lookbook"}
              </a>
              .
            </p>
          )}
          {(meta || spots || closes) && (
            <p className="mt-5 text-base text-[var(--ink-soft)]">
              {[meta, spots, call.status === "OPEN" ? closes : null]
                .filter(Boolean)
                .join("  ·  ")}
            </p>
          )}
          <p className="mt-2 text-base text-[var(--ink-soft)]">
            Open to creators with {wants}.{" "}
            {call.visibility === "QUALIFIED"
              ? "Only they can see it — it is not on the public feed."
              : "Anyone on Nspiire can see it, including people browsing before they join; these are the ones who can answer."}
          </p>
          <p className="mt-6">
            <Link
              href={`/brand/calls/${call.id}/edit`}
              className="text-base underline underline-offset-4"
            >
              Tweak this call
            </Link>
          </p>
        </div>
      </div>

      {call.status === "DECLINED" && (
        <p className="mt-6 rounded-xl border border-[var(--alert)] bg-white px-5 py-4 text-base leading-snug text-[var(--alert)]">
          {call.reviewNote ||
            "This one isn't going out. Reply to the email you signed up with and we'll sort it."}
        </p>
      )}

      {/* ---------------------------------------------------- the numbers */}

      {(call.budgetCents != null || cast.length > 0 || waiting.length > 0) && (
        <Section
          title="Where it stands"
          intro="Your budget, and what the people in it are likely to do. Only you see this."
        >
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-2xl bg-[var(--cream)] px-5 py-6 sm:grid-cols-3 sm:px-6">
            <Figure
              term="Budget"
              value={
                call.budgetCents == null
                  ? "Not set"
                  : formatMoney(call.budgetCents)
              }
              note={
                call.budgetCents == null
                  ? "Add one when you tweak the call"
                  : spendLine(spend)
              }
            />
            <Figure
              term="Committed"
              value={
                spend.committedCents > 0
                  ? formatMoney(spend.committedCents)
                  : "—"
              }
              note={
                cast.length === 0
                  ? "Nobody picked yet"
                  : spend.unpriced > 0
                    ? `${spend.unpriced} of ${cast.length} picked with no figure yet`
                    : `Across ${cast.length} ${cast.length === 1 ? "creator" : "creators"}`
              }
              over={spend.leftCents != null && spend.leftCents < 0}
            />
            <Figure
              term="Spots"
              value={
                call.spots == null
                  ? String(cast.length)
                  : `${cast.length} of ${call.spots}`
              }
              note={
                call.spots == null
                  ? "No number of creators set"
                  : `${Math.max(0, call.spots - cast.length)} still open`
              }
            />
            <Figure
              term="Projected views"
              value={reach.measured === 0 ? "—" : formatCount(reach.views)}
              note={
                cast.length === 0
                  ? "From the creators you pick"
                  : reach.unmeasured > 0
                    ? `${reach.measured} of ${cast.length} measured · one post each`
                    : `One post each, over ${reach.postsSampled} recent posts`
              }
            />
            <Figure
              term="If you took everyone"
              value={
                reachIfAll.measured === 0 ? "—" : formatCount(reachIfAll.views)
              }
              note={
                waiting.length === 0
                  ? "No hands waiting"
                  : `Your picks plus the ${waiting.length} waiting`
              }
            />
            <Figure
              term="Per thousand views"
              value={cpm == null ? "—" : formatMoney(cpm)}
              note={
                cpm == null
                  ? "Needs a committed figure and a view history"
                  : "What you've committed, over the projection"
              }
            />
          </dl>

          {/* The provenance, said once, under the numbers it qualifies. The
              figures above are a sum of per-post averages from real recent
              posts, which is both the most honest thing available and not the
              same as a forecast — so the sentence that says so sits with
              them rather than in a tooltip. */}
          <p className="mt-4 text-sm leading-snug text-[var(--ink-soft)]">
            Projections are each creator&apos;s own recent posts added up — one
            post each, not unique people, and the same audience can be counted
            twice across creators in one niche. Sponsored posts usually land
            under a creator&apos;s organic average.
            {reach.measuredAt && (
              <> Oldest reading here: {ago(reach.measuredAt)}.</>
            )}
          </p>
        </Section>
      )}

      {/* -------------------------------------------------------- the mix */}

      {target && (
        <Section
          title="The mix"
          intro="A campaign this size usually wants a few established names for the floor under it, and a lot of rising ones for the upside. This is a rule of thumb, not a rule."
        >
          <ul className="flex flex-col gap-3">
            {target.map((t) => {
              const got = have.find((h) => h.tier === t.tier)?.count ?? 0;
              return (
                <li
                  key={t.tier}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl border border-[var(--line)] px-5 py-4"
                >
                  <span className="text-base font-medium">
                    {TIER_LABEL[t.tier]}
                    <span className="ml-2 text-sm font-normal text-[var(--ink-soft)]">
                      {TIER_NOTE[t.tier]}
                    </span>
                  </span>
                  <span className="text-base tabular-nums text-[var(--ink-soft)]">
                    {got} of {t.count}
                    {got >= t.count && (
                      <span className="ml-2 text-[var(--orange)]">
                        there
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {unplaced(cast) > 0 && (
            <p className="mt-3 text-sm text-[var(--ink-soft)]">
              {unplaced(cast)} of the creators you picked{" "}
              {unplaced(cast) === 1 ? "has" : "have"} no follower count on
              record, so {unplaced(cast) === 1 ? "it isn't" : "they aren't"}{" "}
              counted in a band above.
            </p>
          )}
        </Section>
      )}

      {/* ------------------------------------------------------ the picks */}

      {cast.length > 0 && (
        <Section
          title="You picked"
          intro={`${mixLine(have)}  ·  ${reachLine(reach)}`}
        >
          <ul className="flex flex-col gap-4">
            {chosen.map((a) => (
              <li
                key={a.id}
                className="rounded-2xl border border-[var(--line)] px-5 py-5"
              >
                <Who creator={a.creator} />
                <p className="mt-3 text-base leading-snug text-[var(--orange)]">
                  Both of you said yes.{" "}
                  {a.offerCents
                    ? `${formatMoney(a.offerCents)} committed — terms go to them next.`
                    : "Terms go to them next."}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ------------------------------------------------------ hands up */}

      {call.status === "PENDING" ? (
        <Section title="Hands up">
          <p className="text-base leading-snug text-[var(--ink-soft)]">
            Nobody has seen it yet — it goes out once we&apos;ve read it.
          </p>
        </Section>
      ) : (
        <Section
          title={
            raised.length === 0
              ? "Hands up"
              : raised.length === 1
                ? "One hand up"
                : `${raised.length} hands up`
          }
          intro={
            raised.length > 0
              ? suggesting
                ? `They put themselves forward for this. Each figure starts where your own band${payLine(call) ? ` (${payLine(call)})` : ""} puts a creator that size — the top for an established name, the bottom for a rising one. Change any of them to whatever you mean to pay; nobody is shown it until terms go out.`
                : "They put themselves forward for this. Take the ones you want, at what you're putting behind them."
              : chosen.length > 0
                ? "Nobody else waiting on you."
                : "Nobody yet. Calls usually take a day or two to find the right people."
          }
        >
          <ul className="flex flex-col gap-4">
            {raised.map((a) => {
              const member = castMember(a);
              const tier = tierOf(member.followerCount);
              const ahead = runningAheadLine(member.metrics);
              const m = parseMetrics(member.metrics);
              return (
                <li
                  key={a.id}
                  className="rounded-2xl border border-[var(--line)] px-5 py-5"
                >
                  {/* min-w-0 flex-1 on the name block, so the chip keeps the
                      right edge instead of being pushed under whichever
                      creators happen to have a long niche line. */}
                  <div className="flex items-start justify-between gap-x-4">
                    <div className="min-w-0 flex-1">
                      <Who creator={a.creator} />
                    </div>
                    <TierChip tier={tier} />
                  </div>

                  {/* What the line above does not say: how much is behind
                      those averages, and whether this account is being pushed
                      past its own following — the honest version of "fast
                      rising". See runningAhead() for why that is a view ratio
                      rather than a growth rate. */}
                  <p className="mt-1 text-base text-[var(--ink-soft)]">
                    {[
                      ahead,
                      m.sampleSize > 0
                        ? `${m.sampleSize} recent ${m.sampleSize === 1 ? "post" : "posts"} measured`
                        : "No posts measured yet — nothing to project from",
                    ]
                      .filter(Boolean)
                      .join("  ·  ")}
                  </p>

                  {/* Where they said they would post it, and what that
                      comes to. This is the thing the offer box below is
                      prefilled from, so it is said in the open rather than
                      left as an unexplained total. */}
                  {handLine(a.platforms) && (
                    <p className="mt-2 text-base text-[var(--ink)]">
                      {handLine(a.platforms)}
                    </p>
                  )}

                  {a.note && (
                    <p className="mt-3 text-base leading-snug text-[var(--ink)]">
                      &ldquo;{a.note}&rdquo;
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-end gap-3">
                    <form
                      action={chooseApplicant}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <input
                        type="hidden"
                        name="applicationId"
                        value={a.id}
                      />
                      <input type="hidden" name="callId" value={call.id} />
                      <label className="flex flex-col gap-1">
                        <span className="text-sm text-[var(--ink-soft)]">
                          What you&apos;re putting behind them
                        </span>
                        <input
                          name="offer"
                          inputMode="decimal"
                          maxLength={14}
                          defaultValue={field(
                            suggestOffer(forHand(a.platforms), spend, tier),
                          )}
                          placeholder={payLine(call) ?? "$500"}
                          aria-label={`What you're paying ${a.creator.name}`}
                          className="h-12 w-36 rounded-xl border border-[var(--line)] bg-white px-4 text-base tabular-nums outline-none transition-colors focus:border-[var(--orange)]"
                        />
                      </label>
                      <ConsoleSubmit pending="Choosing…">
                        Choose them
                      </ConsoleSubmit>
                    </form>
                    <form action={passApplicant}>
                      <input
                        type="hidden"
                        name="applicationId"
                        value={a.id}
                      />
                      <input type="hidden" name="callId" value={call.id} />
                      <ConsoleSubmit variant="outline" pending="Passing…">
                        Not this one
                      </ConsoleSubmit>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {call.status === "OPEN" && (
        <form action={closeCall} className="mt-12">
          <input type="hidden" name="callId" value={call.id} />
          <button
            type="submit"
            className="text-base text-[var(--ink-soft)] underline underline-offset-4"
          >
            Close this call
          </button>
        </form>
      )}

      {call.status === "CLOSED" && (
        <div className="mt-12">
          <Link href="/brand/calls/new" className={OUTLINE}>
            Put out another
          </Link>
        </div>
      )}
      </div>
    </main>
  );
}

/* --------------------------------------------------------------- pieces */

/**
 * An application as the arithmetic wants it.
 *
 * followerCount falls back to the figure inside metrics, exactly as the Who
 * line does: a synced account carries it in both places and a hand-entered
 * one sometimes only in the metrics blob, and a creator silently landing in
 * "no band" over which column was filled would be a tiering bug nobody could
 * see.
 */
function castMember(a: {
  offerCents: number | null;
  creator: {
    id: string;
    name: string;
    socials: {
      handle: string;
      followerCount: number | null;
      metrics: unknown;
      verifiedAt: Date | null;
      verifiedHandle: string | null;
    }[];
  };
}): CastMember {
  const s = provenFirst(a.creator.socials)[0];
  const m = parseMetrics(s?.metrics);
  return {
    creatorId: a.creator.id,
    name: a.creator.name,
    handle: s?.handle ?? null,
    followerCount: s?.followerCount ?? m.followerCount,
    metrics: s?.metrics ?? {},
    offerCents: a.offerCents,
  };
}

/** Cents into something a text box can hand straight back to toCents(). */
function field(cents: number | null): string {
  if (cents == null || cents <= 0) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** "yesterday", "6 days ago", "3 weeks ago" — never a timestamp. */
function ago(at: Date, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - at.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 9) return `${weeks} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-12">
      <h2 className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--ink-faint)]">
        {title}
      </h2>
      {intro && (
        <p className="mt-2 text-base leading-snug text-[var(--ink-soft)]">{intro}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/**
 * One figure, its name and the sentence that qualifies it.
 *
 * The note is not optional in practice: every number on this page is either
 * incomplete, projected or both, and a bare figure invites a brand to quote
 * it without the caveat.
 */
function Figure({
  term,
  value,
  note,
  over,
}: {
  term: string;
  value: string;
  note: string;
  over?: boolean;
}) {
  return (
    <div>
      <dt className="text-sm text-[var(--ink-soft)]">{term}</dt>
      <dd
        className={`mt-1 font-display text-2xl font-medium tabular-nums ${
          over ? "text-[var(--alert)]" : ""
        }`}
      >
        {value}
      </dd>
      <dd className="mt-1 text-sm leading-snug text-[var(--ink-soft)]">{note}</dd>
    </div>
  );
}

/**
 * Which band a creator is in, as a chip beside their name.
 *
 * A null tier gets a chip too, saying so. Rendering nothing would leave the
 * one creator nobody has a follower count for looking identical to a creator
 * whose band simply didn't fit on the line, and "we don't know" is the fact
 * the brand needs in order to go and ask.
 */
function TierChip({ tier }: { tier: Tier | null }) {
  return (
    <span className="shrink-0 rounded-full border border-[var(--line)] px-3 py-1 text-sm text-[var(--ink)]">
      {tier ? TIER_LABEL[tier] : "Band unknown"}
    </span>
  );
}

/** A creator, told the way the roster tells it: audience, never price. */
function Who({
  creator,
}: {
  creator: {
    name: string;
    niche: string | null;
    socials: {
      handle: string;
      followerCount: number | null;
      metrics: unknown;
      verifiedAt: Date | null;
      verifiedHandle: string | null;
    }[];
  };
}) {
  const s = provenFirst(creator.socials)[0];
  const m = parseMetrics(s?.metrics);
  const facts = [
    creator.niche,
    s ? formatCount(s.followerCount ?? m.followerCount) : null,
    m.avgViews != null
      ? `${formatCount(Math.round(m.avgViews))} avg views`
      : null,
    // byFollowers, because that is the one brands quote — and it is named on
    // the line so it cannot be mistaken for the by-views figure.
    m.engagementRateByFollowers != null
      ? `${formatRate(m.engagementRateByFollowers)} engagement`
      : null,
  ].filter(Boolean);

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-xl font-medium">{creator.name}</span>
        {s && (
          <span className="text-base text-[var(--ink-soft)]">
            @{s.handle}
            {/* An applicant is somebody a brand is about to pick and pay, so
                an unconfirmed handle says so here rather than nowhere. The
                platform has not told us this account is theirs; the money
                gate in lib/money/funding.ts refuses a release until it has. */}
            {!accountIsProven(s) && " (unconfirmed)"}
          </span>
        )}
      </div>
      {facts.length > 0 && (
        <p className="mt-1 text-base text-[var(--ink-soft)]">{facts.join("  ·  ")}</p>
      )}
    </div>
  );
}
