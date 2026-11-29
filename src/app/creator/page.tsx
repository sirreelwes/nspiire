import Link from "next/link";
import { CreatorNav } from "@/components/CreatorNav";
import { PageLead } from "@/components/PageLead";
import { needsYou } from "@/lib/creators/needsYou";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import {
  formatDays,
  formatMoney,
  parseTerms,
  termsApprovalIsCurrent,
} from "@/lib/deals/terms";
import { STATE_LABELS } from "@/lib/deals/labels";
import type { DealState } from "@/lib/deals/stateMachine";
import {
  creatorAcceptBrand,
  creatorApproveTerms,
  creatorDeclineBrand,
  creatorRequestTermsChanges,
  refreshPayoutStatus,
  setRosterListing,
  startPayoutSetup,
  updateRates,
} from "./actions";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { looksRelevant } from "@/lib/calls/poster";
import { floorLine, lowestFloor, reachesFloor } from "@/lib/calls/match";
import { parseGuardrails } from "@/lib/deals/guardrails";
import {
  HOUSE_LINE,
  bestAccount,
  freeByUncheckedReach,
  canSeeCall,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";
import { KILL_FEE_BPS, describeFee } from "@/lib/money/funding";
import { stripeConfigured } from "@/lib/money/stripe";
import { CreatorSetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

/** What went wrong, said plainly and without blaming the creator. */
const ERRORS: Record<string, string> = {
  rate: "At least one format needs a number that can be read — nothing saved.",
};

/**
 * A creator's own view.
 *
 * Every query here scopes on the id from requireCreator() — never on a route
 * param or a form field, which is how one creator ends up reading another's
 * deals. This is a separate page tree from the operator console for the same
 * reason: there is no shared page where a missing `where` clause leaks a
 * roster.
 *
 * Sections appear in the order the greeting prioritises them — money to sign
 * off, calls they were picked for, brands who asked, then open calls — and a section
 * with nothing in it is not rendered. An empty "Your deals" box above the one
 * thing that needs doing is furniture.
 */
export default async function CreatorHomePage(props: PageProps<"/creator">) {
  const creator = await requireCreator();
  const {
    error,
    rates: saved,
    payout,
    tiktok,
  } = await props.searchParams;

  const now = new Date();

  const [socials, deals, inbound, openCalls, chosen] = await Promise.all([
    prisma.socialAccount.findMany({ where: { creatorId: creator.id } }),
    prisma.deal.findMany({
      where: { creatorId: creator.id },
      include: { brand: true },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.brandInterest.findMany({
      where: { creatorId: creator.id, status: "SENT" },
      include: { brandAccount: true, brief: true },
      orderBy: { createdAt: "desc" },
    }),
    // Calls this creator has not answered. The feed itself is /creator/calls;
    // what sits here is the top of it, because a creator who never finds that
    // page never sees the one surface where the brand asked first.
    prisma.call.findMany({
      where: {
        status: "OPEN",
        OR: [{ closesAt: null }, { closesAt: { gt: now } }],
        applications: { none: { creatorId: creator.id } },
      },
      include: {
        brandAccount: { select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } } },
        brief: { select: { artistName: true, trackUrl: true } },
        _count: { select: { applications: { where: { status: "CHOSEN" } } } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Calls they were picked for. Mutual already — they raised a hand and the
    // brand said yes — so this is the one section on the page that is a
    // result rather than a decision.
    prisma.callApplication.findMany({
      where: { creatorId: creator.id, status: "CHOSEN" },
      include: {
        call: {
          include: {
            brandAccount: { select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true } } } },
            brief: { select: { artistName: true, trackUrl: true } },
            _count: { select: { applications: { where: { status: "CHOSEN" } } } },
          },
        },
      },
      orderBy: { decidedAt: "desc" },
    }),
  ]);

  const primary = socials[0];

  // An invite carries only a name and an email, so a new account has no niche,
  // no handle and no rate card — nothing the calls or the advisor can run on.
  // Showing an empty dashboard would just be a dead end.
  const needsSetup = !creator.niche || !primary;

  // The same price match the feed makes — reachesFloor() against this
  // creator's own floor. It has to be the same set here, or the greeting
  // counts calls that the feed then doesn't show and the number reads as a
  // bug. Everything below counts `reachable`, never `openCalls`.
  // And the brand's own limit: a call kept for qualified creators is not
  // counted for someone it isn't shown to.
  const reachable = openCalls
    .filter((c) => canSeeCall(c, creator.audience))
    .filter((c) => reachesFloor(c, creator.guardrails));

  // The card, as rows, so "what you'll take" can be shown and edited. Rate
  // card and floors are two Json maps keyed the same way; a format in one and
  // not the other falls back to the rate, which is what onboarding stores when
  // no floor was given.
  const guards = parseGuardrails(creator.guardrails);
  const card = (creator.rateCard ?? {}) as Record<string, unknown>;
  const rates = Object.entries(card)
    .filter(([, cents]) => typeof cents === "number" && cents > 0)
    .map(([format, cents]) => ({
      format,
      rateCents: cents as number,
      floorCents: guards.floorRatesCents[format] ?? (cents as number),
    }));
  const lowFloor = lowestFloor(creator.guardrails);

  // The strongest account they have, for the membership line. Named rather
  // than inlined because the JSX below reads it twice.
  const membershipBest = bestAccount(creator.audience);

  // Nothing on file that came from a platform. The membership line and every
  // call's follower bar read a synced figure and nothing else, so connecting
  // is the one control on this page that can move either — and for a creator
  // whose own numbers are already over the line it is the only one.
  const nothingSynced = creator.audience.every((a) => !a.synced);
  const wouldBeFree = freeByUncheckedReach(creator.audience);

  // Two of them on this page, closest-to-them first. The rest are one tap
  // away: a feed belongs on the feed, not stacked under a dashboard.
  const callsShown = [...reachable]
    .sort(
      (a, b) =>
        Number(looksRelevant(b, creator.niche)) -
        Number(looksRelevant(a, creator.niche)),
    )
    .slice(0, 2);

  const greeting = needsYou({
    firstName: creator.name.split(" ")[0],
    toSign: deals.filter((d) => !termsApprovalIsCurrent(d)).length,
    toAnswer: inbound.length,
    callsOpen: reachable.length,
    justChosen: chosen.filter(
      (a) =>
        a.decidedAt != null &&
        now.getTime() - a.decidedAt.getTime() < 7 * 86_400_000,
    ).length,
  });

  // Back from the TikTok round trip, which is a redirect and not a form, so
  // it says its piece here. One of four words and never TikTok's own error
  // string — see back() in api/tiktok/callback/route.ts.
  const tiktokAside =
    tiktok === "connected"
      ? "Connected. Your followers and your last posts now come straight from TikTok — that is the number every call counts."
      : tiktok === "mismatch"
        ? "Connected — but that account isn't the handle on your profile, so the handle still isn't proven. If the handle here is a typo, connect the right account or tell us and we'll fix it. Brands only see an account the platform has confirmed."
        : tiktok === "failed"
          ? "TikTok didn't finish that. Nothing on your account changed, and you can start it again whenever you like."
          : tiktok === "off"
            ? "TikTok connections aren't switched on at this end yet. Your numbers stand as they are until they can be checked, and that is on Nspiire rather than you."
            : null;

  const aside =
    tiktokAside ??
    (typeof error === "string" && ERRORS[error]
      ? ERRORS[error]
      : saved
          ? "Saved. That's the line Nspiire holds, and the calls here follow it."
          : payout === "ready"
            ? "Stripe says you're all set. You get paid the moment a post is verified."
            : payout === "waiting"
              ? "Stripe still wants something from you — open it again and finish the last step."
              : payout === "back"
                ? "Thanks. Checking with Stripe whether that went through."
                : null);


  // What content review is waiting on this creator. Read off the latest cut
  // per deal: submissions are append-only, so a superseded v1 keeps saying
  // CHANGES_REQUESTED forever and counting rows would overstate it.
  const cuts = await prisma.submission.findMany({
    where: { deal: { creatorId: creator.id } },
    select: { dealId: true, version: true, status: true, postedUrl: true },
    orderBy: { version: "desc" },
  });
  const latestCut = new Map<string, (typeof cuts)[number]>();
  for (const c of cuts) if (!latestCut.has(c.dealId)) latestCut.set(c.dealId, c);
  const owedCuts = [...latestCut.values()].filter(
    (c) =>
      c.status === "CHANGES_REQUESTED" ||
      (c.status === "ACCEPTED" && !c.postedUrl),
  ).length;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:py-16">
      <CreatorNav current="account" owed={owedCuts} />

      {needsSetup ? (
        <CreatorSetupForm
          name={creator.name}
          error={typeof error === "string" ? error : undefined}
        />
      ) : (
        <>
          {/* The one thing this page is for, said first. The creator's own
              numbers deliberately do NOT live here — this page is "which of
              these look interesting", and a wall of stats above it makes it a
              report instead of a conversation. */}
          <PageLead>
            <p>
              {greeting.lead}{" "}
              <span className="text-neutral-500">{greeting.follow}</span>
            </p>
            {aside && (
              <p className="mt-3 text-base text-neutral-500">{aside}</p>
            )}
          </PageLead>

          {deals.length > 0 && (
            <Section title="Your deals">
              <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {deals.map((d) => (
                  <DealCard key={d.id} deal={d} />
                ))}
              </ul>
            </Section>
          )}

          {/* Already mutual: they raised a hand and the brand said yes. */}
          {chosen.length > 0 && (
            <Section
              title={chosen.length === 1 ? "You're in" : "You're in on these"}
              intro="You raised your hand, they picked you. The terms come to you — you still approve the money."
            >
              <ul className="flex flex-col gap-8">
                {chosen.map((a) => (
                  <CallCard
                    key={a.id}
                    call={a.call}
                    href={`/creator/calls/${a.callId}`}
                    chosenCount={a.call._count.applications}
                    standing="You're in"
                  />
                ))}
              </ul>
            </Section>
          )}

          {/* Brands who came looking: somebody searched the roster and asked
              for THEM, which is a different and better signal than a call. */}
          {inbound.length > 0 && (
            <Section
              title="Brands who asked for you"
              intro="They can't reach you unless you say yes."
            >
              <ul className="flex flex-col gap-4">
                {inbound.map((i) => (
                  <li
                    key={i.id}
                    className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800"
                  >
                    <p className="text-lg font-medium">{i.brandAccount.companyName}</p>
                    {i.brief && (
                      <p className="mt-1 text-base leading-snug text-neutral-500">
                        Wants you to use {i.brief.artistName}&apos;s song in one
                        of your videos{i.brief.mood ? ` — “${i.brief.mood}”` : ""}.{" "}
                        <a
                          href={i.brief.trackUrl}
                          className="underline underline-offset-4"
                          rel="noreferrer"
                        >
                          Listen
                        </a>
                        {i.brief.postingWindow ? ` · ${i.brief.postingWindow}` : ""}
                      </p>
                    )}
                    {i.note && (
                      <p className="mt-2 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                        &ldquo;{i.note}&rdquo;
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-3">
                      <form action={creatorAcceptBrand}>
                        <input type="hidden" name="interestId" value={i.id} />
                        <SubmitButton pending="Opening it up…">Talk to them</SubmitButton>
                      </form>
                      <form action={creatorDeclineBrand}>
                        <input type="hidden" name="interestId" value={i.id} />
                        <SubmitButton variant="secondary" pending="Declining…">
                          No thanks
                        </SubmitButton>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {/* Brands who said what they wanted before anyone asked them. The
              creator chooses here. */}
          {callsShown.length > 0 && (
            <Section
              title={reachable.length === 1 ? "A call is open" : "Calls open now"}
              intro="Raise your hand on the ones you want. Nobody can reach you until you do."
            >
              <ul className="flex flex-col gap-8">
                {callsShown.map((c) => (
                  <CallCard
                    key={c.id}
                    call={c}
                    href={`/creator/calls/${c.id}`}
                    chosenCount={c._count.applications}
                    forYou={looksRelevant(c, creator.niche)}
                  />
                ))}
              </ul>
              <div className="mt-6">
                <Link href="/creator/calls" className={arch("secondary", "md")}>
                  {reachable.length > 2
                    ? `See all ${reachable.length} calls`
                    : "See all calls"}
                </Link>
              </div>
            </Section>
          )}

          {/* What the price match runs on. Behind a press, because a creator
              opening this page is not usually here to edit a rate — but it
              has to BE here: the floor decides which calls they are shown, and
              a number you can't change is not a number you set. */}
          <Section title="What you'll take">
            <div className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800">
              {rates.length === 0 ? (
                <p className="text-base leading-snug text-neutral-500">
                  You haven&apos;t set a rate yet, so every open call reaches
                  you. Set what you charge and the ones paying under it stop
                  showing up.
                </p>
              ) : (
                <>
                  <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
                    Nspiire doesn&apos;t show you calls paying under your
                    floor, and never accepts terms under it.{" "}
                    {lowFloor != null && (
                      <>Right now that line is {floorLine(lowFloor)}.</>
                    )}
                  </p>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-neutral-500 underline underline-offset-4">
                      Change it
                    </summary>
                    <form action={updateRates} className="mt-4 flex flex-col gap-5">
                      {rates.map(({ format, rateCents, floorCents }) => (
                        <div key={format} className="flex flex-col gap-2">
                          <span className="text-sm uppercase tracking-[0.14em] text-neutral-400">
                            {format}
                          </span>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <label className="flex flex-col gap-1">
                              <span className="text-sm text-neutral-500">
                                You ask
                              </span>
                              <input
                                name={`rate:${format}`}
                                inputMode="decimal"
                                defaultValue={formatMoney(rateCents)}
                                className="rounded-xl border border-neutral-300 bg-transparent px-4 py-3 text-base dark:border-neutral-700"
                              />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="text-sm text-neutral-500">
                                You won&apos;t go under
                              </span>
                              <input
                                name={`floor:${format}`}
                                inputMode="decimal"
                                defaultValue={formatMoney(floorCents)}
                                className="rounded-xl border border-neutral-300 bg-transparent px-4 py-3 text-base dark:border-neutral-700"
                              />
                            </label>
                          </div>
                        </div>
                      ))}
                      <p className="text-sm leading-snug text-neutral-500">
                        A floor above what you ask would fail its own check, so
                        the one you had is kept if that happens. Raising your
                        floor shows you fewer calls; lowering it shows you more.
                      </p>
                      <SubmitButton pending="Saving…">Save</SubmitButton>
                    </form>
                  </details>
                </>
              )}
            </div>
          </Section>

          {/* What Nspiire costs them, which for most creators here is
              nothing. It is a section rather than a banner on purpose: a
              price that shouts at a creator who has already cleared the line
              is a price they start wondering about. */}
          <Section title="Your membership">
            <div className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800">
              <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
                {creator.tier === "PRO" ? (
                  <>
                    Pro, and free — that comes with {HOUSE_LINE}
                    {membershipBest?.followerCount != null && (
                      <>
                        , and you have{" "}
                        {membershipBest.followerCount.toLocaleString("en-US")}{" "}
                        on {platformLabel(membershipBest.platform)}
                      </>
                    )}
                    .
                  </>
                ) : creator.tier === "PAID" ? (
                  <>
                    Paid, {membershipPrice()} a month — the full brief on every
                    call. Clear {HOUSE_LINE} and you&apos;re Pro, which is free.
                  </>
                ) : (
                  <>
                    Free — you can browse every public call and what it pays.
                    Paid ({membershipPrice()} a month) opens the full brief and
                    your hand; {HOUSE_LINE} makes you Pro, for free.
                  </>
                )}
              </p>
              {nothingSynced && (
                <>
                  <p className="mt-3 text-base leading-snug text-neutral-500">
                    {wouldBeFree
                      ? `Your own figures are over ${HOUSE_LINE}, and a number typed into a form is not one a brand can be held to. Connect TikTok and your follower count is read from the platform itself — if it clears, this is free from that moment.`
                      : "The figures that decide this are the ones read off the platform rather than the ones typed into a form. Connect TikTok and your follower count and your last posts come from TikTok itself."}
                  </p>
                  <a
                    href="/api/tiktok/connect"
                    className={arch("primary", "md", "mt-4")}
                  >
                    Connect TikTok
                  </a>
                </>
              )}
              <Link
                href="/creator/membership"
                className="mt-3 inline-block text-sm text-neutral-500 underline underline-offset-4"
              >
                What membership covers
              </Link>
            </div>
          </Section>

          {/* Getting paid. Sits above the roster toggle because it is the one
              setting here that decides whether money can actually reach them,
              and a creator who has done the work and cannot be paid is the
              worst state this product has. */}
          <Section title="Getting paid">
            <div className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800">
              <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
                {creator.payoutsEnabled
                  ? "You're set up. Brands pay before you make anything, the money waits at Stripe, and it lands in your account once your post is verified."
                  : creator.stripeAccountId
                    ? "You started this and Stripe is still waiting on something — usually an ID photo or your bank details. Until it's finished, money can be held for you but not paid out."
                    : "Brands pay up front, before you make anything. Stripe holds it and pays you when your post goes live. Set this up once and it's done."}
              </p>
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-neutral-500 underline underline-offset-4">
                  Who holds the money
                </summary>
                <p className="mt-2 text-sm leading-snug text-neutral-500">
                  Stripe does — never Nspiire, and never the brand. They pay it in
                  when they commit, so you&apos;re not making anything on a
                  promise, and it moves to you when the post is up and
                  checked. If they turn the work down after their two rounds of
                  changes, you keep {describeFee(KILL_FEE_BPS)} of the deal and
                  Nspiire takes nothing from it. Your bank details go to
                  Stripe, which never passes them back here.
                </p>
              </details>
              {stripeConfigured() ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <form action={startPayoutSetup}>
                    <SubmitButton
                      variant={creator.payoutsEnabled ? "secondary" : "primary"}
                      pending="Opening Stripe…"
                    >
                      {creator.payoutsEnabled
                        ? "Update your details"
                        : creator.stripeAccountId
                          ? "Finish setting up"
                          : "Set up getting paid"}
                    </SubmitButton>
                  </form>
                  {creator.stripeAccountId && !creator.payoutsEnabled && (
                    <form action={refreshPayoutStatus}>
                      <SubmitButton variant="secondary" pending="Checking…">
                        I&apos;ve finished — check again
                      </SubmitButton>
                    </form>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-sm text-neutral-500">
                  Payouts aren&apos;t switched on yet on this deployment. When
                  they are, this is where you&apos;ll set them up.
                </p>
              )}
            </div>
          </Section>

          {/* Consent to being found. One line and a button; what brands would
              and would not see sits behind a press, because a creator agreeing
              to "be listed" without being able to check what is shown has not
              agreed to anything in particular. */}
          <Section title="Being found by brands">
            <div className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800">
              <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
                {creator.listedOnRoster
                  ? "Brands on Nspiire can see you and ask to work with you. They still can't reach you until you say yes."
                  : "Brands on Nspiire can't see you yet."}
              </p>
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-neutral-500 underline underline-offset-4">
                  What they&apos;d see
                </summary>
                <p className="mt-2 text-sm leading-snug text-neutral-500">
                  Your name, handle, niche, follower count, average views and
                  engagement. Never your rates, your floor, your email, or any
                  deal you&apos;ve done. Your price is something quoted to a
                  brand, not something they look up.
                </p>
              </details>
              <form action={setRosterListing} className="mt-4">
                <input
                  type="hidden"
                  name="listed"
                  value={creator.listedOnRoster ? "off" : "on"}
                />
                <SubmitButton
                  variant={creator.listedOnRoster ? "secondary" : "primary"}
                  pending={creator.listedOnRoster ? "Taking you off…" : "Adding you…"}
                >
                  {creator.listedOnRoster ? "Take me off the roster" : "Put me on the roster"}
                </SubmitButton>
              </form>
              {creator.listedOnRoster && (
                <p className="mt-3 text-sm text-neutral-500">
                  Coming off stops new brands finding you. Conversations
                  you&apos;ve already accepted carry on.
                </p>
              )}
            </div>
          </Section>
        </>
      )}
    </main>
  );
}

/* --------------------------------------------------------------- pieces */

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
      <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
        {title}
      </h2>
      {intro && <p className="mt-2 text-base text-neutral-500">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

type DealRow = {
  id: string;
  state: string;
  terms: unknown;
  termsApprovedAt: Date | null;
  termsApprovedFingerprint: string | null;
  creatorTermsNote: string | null;
  brand: { name: string };
};

function DealCard({ deal: d }: { deal: DealRow }) {
  const terms = parseTerms(d.terms);
  const approved = termsApprovalIsCurrent(d);
  // Approved once, then edited: the fingerprint no longer matches and it
  // needs looking at again.
  const stale = !approved && d.termsApprovedAt != null;

  return (
    <li className="px-5 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-lg font-medium">{brandName(d.brand.name)}</span>
        <span className="shrink-0 text-sm text-neutral-500">
          {STATE_LABELS[d.state as DealState]}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 text-base sm:grid-cols-4">
        <Term label="You get" value={formatMoney(terms.amountCents, terms.currency)} />
        <Term label="Format" value={terms.format || "—"} />
        <Term label="They can run it" value={formatDays(terms.usageDays)} />
        <Term label="Exclusivity" value={formatDays(terms.exclusivityDays)} />
      </dl>
      {terms.deliverables && (
        <p className="mt-3 text-base leading-snug text-neutral-600 dark:text-neutral-300">
          {terms.deliverables}
        </p>
      )}

      {approved ? (
        <p className="mt-4 text-base font-medium text-[var(--logo-accent)]">
          You approved these terms.
        </p>
      ) : (
        <div className="mt-4">
          {stale ? (
            <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-base text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              These terms changed after you approved them. Have another look.
            </p>
          ) : null}
          {d.creatorTermsNote && (
            <p className="mb-3 text-base text-neutral-500">
              You asked for changes: “{d.creatorTermsNote}”
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <form action={creatorApproveTerms}>
              <input type="hidden" name="dealId" value={d.id} />
              <SubmitButton pending="Approving…">Approve these terms</SubmitButton>
            </form>
            <form action={creatorRequestTermsChanges} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="dealId" value={d.id} />
              <input
                name="note"
                placeholder="What needs to change?"
                className="rounded-xl border border-neutral-300 px-4 py-2.5 text-base dark:border-neutral-700 dark:bg-neutral-900"
              />
              <SubmitButton variant="secondary" pending="Sending…">
                Ask for changes
              </SubmitButton>
            </form>
          </div>
        </div>
      )}
    </li>
  );
}

function Term({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-neutral-500">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

/* ----------------------------------------------------------------- copy */

/**
 * A brand's name, without a bracketed descriptor some older Brand rows carry
 * after it — "Aroma Academy (wine aroma training kits)" reads as
 * "Aroma Academy".
 */
function brandName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}
