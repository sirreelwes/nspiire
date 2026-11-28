import Link from "next/link";
import { LogoMark } from "@/components/Logo";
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
import { adviseForOpportunity, windowsFor } from "@/lib/deals/opportunityTerms";
import { adviceForCreator } from "@/lib/deals/creatorAdvice";
import type { TermsAdvice } from "@/lib/deals/advisor";
import type { DealState } from "@/lib/deals/stateMachine";
import {
  creatorAcceptBrand,
  creatorApproveOutreach,
  creatorApproveTerms,
  creatorDeclineBrand,
  creatorDeclineOutreach,
  creatorPreviewOutreach,
  creatorRequestTermsChanges,
  creatorSignOut,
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
  BILLING_OPEN,
  HOUSE_LINE,
  bestAccount,
  freeByUncheckedReach,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";
import { KILL_FEE_BPS, describeFee } from "@/lib/money/funding";
import { stripeConfigured } from "@/lib/money/stripe";
import { CreatorSetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

/* Pitch drafts the outreach email from this page's server action, and a model
   call outruns the platform's default function limit — the same abort that
   killed "Find brand partners". */
export const maxDuration = 300;

/**
 * How many brands are put in front of a creator at once.
 *
 * Scout already returns four a run, but that only caps what gets ADDED: three
 * runs and the page showed twelve, every one with two buttons. Three is a
 * choice; twelve is a spreadsheet. The rest wait behind "show me three more",
 * so nothing is hidden for good — it is just not all shouted at once.
 */
const SHORTLIST_BATCH = 3;

/** What went wrong, said plainly and without blaming the creator. */
const ERRORS: Record<string, string> = {
  draft: "That email couldn't be written just now. Give it a minute and try again.",
  nodraft: "That one needs an email written before you can approve it.",
  empty: "The subject and the message both need something in them.",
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
 * off, brands who asked, emails to read, then the shortlist — and a section
 * with nothing in it is not rendered. An empty "Your deals" box above the one
 * thing that needs doing is furniture.
 */
export default async function CreatorHomePage(props: PageProps<"/creator">) {
  const creator = await requireCreator();
  const {
    error,
    show,
    skipped,
    rates: saved,
    payout,
    tiktok,
  } = await props.searchParams;

  const now = new Date();

  const [socials, deals, inbound, opportunities, openCalls, chosen] = await Promise.all([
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
    // SOURCED = waiting on the creator. QUALIFIED = they said yes and it is
    // now with their manager. Both are loaded, so approving something does not
    // make it vanish with no trace of what they decided.
    prisma.opportunity.findMany({
      where: { creatorId: creator.id, status: { in: ["SOURCED", "QUALIFIED"] } },
      include: { brand: true },
      orderBy: [{ fitScore: "desc" }, { createdAt: "desc" }],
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
        brandAccount: { select: { companyName: true } },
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
            brandAccount: { select: { companyName: true } },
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
  // no handle and no rate card — nothing Scout or the advisor can run on.
  // Showing an empty dashboard would just be a dead end.
  const needsSetup = !creator.niche || !primary;

  // Three piles. Drafted emails are the ones actually waiting on a decision,
  // so they come first; the shortlist is what is being proposed; approved ones
  // are out of the creator's hands and only kept for the record.
  const toRead = opportunities.filter((o) => o.status === "SOURCED" && !!o.draftBody);
  const shortlist = opportunities.filter((o) => o.status === "SOURCED" && !o.draftBody);
  const approved = opportunities.filter((o) => o.status === "QUALIFIED");

  // ?show=6 widens the batch. Clamped so a hand-edited URL cannot do anything
  // the button could not.
  const requested = Number(typeof show === "string" ? show : SHORTLIST_BATCH);
  const limit = Math.min(
    shortlist.length,
    Math.max(
      SHORTLIST_BATCH,
      Number.isFinite(requested) ? Math.ceil(requested / SHORTLIST_BATCH) * SHORTLIST_BATCH : SHORTLIST_BATCH,
    ),
  );
  const shown = shortlist.slice(0, limit);
  const remaining = shortlist.length - shown.length;
  const pick = shortlist[0] ?? null;

  // What to ask for. The advisor prices the CREATOR — rate card,
  // floor, engagement — so the number depends only on the format, and one
  // call per distinct format covers every card. Computed here so the creator
  // sees the number BEFORE approving outreach; approveOpportunity writes the
  // same figure, from the same function, onto the deal later.
  const formats = [...new Set([...toRead, ...shown].map((o) => o.suggestedFormat ?? ""))];
  const adviceByFormat = new Map<string, TermsAdvice>(
    await Promise.all(
      formats.map(
        async (format) =>
          [
            format,
            await adviseForOpportunity(prisma, { creator, social: primary, format }),
          ] as const,
      ),
    ),
  );
  const windows = windowsFor(creator.guardrails);

  // When every brand on show would get the same ask, say it once above the
  // list instead of printing the same big number on every card. Per-card
  // figures come back the moment they differ.
  const shownAdvice = shown.map((o) => adviceByFormat.get(o.suggestedFormat ?? ""));
  const oneFormat = shown.length > 0 && formats.length === 1 ? shown[0].suggestedFormat ?? "" : null;
  const oneAmount =
    shownAdvice.length > 0 &&
    shownAdvice.every((a) => a && a.amountCents != null && a.amountCents === shownAdvice[0]!.amountCents)
      ? shownAdvice[0]!.amountCents
      : null;

  // The same price match the feed makes — reachesFloor() against this
  // creator's own floor. It has to be the same set here, or the greeting
  // counts calls that the feed then doesn't show and the number reads as a
  // bug. Everything below counts `reachable`, never `openCalls`.
  const reachable = openCalls.filter((c) => reachesFloor(c, creator.guardrails));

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
    toReview: shortlist.length,
    toRead: toRead.length,
    toSign: deals.filter((d) => !termsApprovalIsCurrent(d)).length,
    toAnswer: inbound.length,
    callsOpen: reachable.length,
    justChosen: chosen.filter(
      (a) =>
        a.decidedAt != null &&
        now.getTime() - a.decidedAt.getTime() < 7 * 86_400_000,
    ).length,
    pick: pick ? brandName(pick.brand.name) : null,
  });

  // Back from the TikTok round trip, which is a redirect and not a form, so
  // it says its piece here. One of three words and never TikTok's own error
  // string — see back() in api/tiktok/callback/route.ts.
  const tiktokAside =
    tiktok === "connected"
      ? "Connected. Your followers and your last posts now come straight from TikTok — that is the number every call counts."
      : tiktok === "failed"
        ? "TikTok didn't finish that. Nothing on your account changed, and you can start it again whenever you like."
        : tiktok === "off"
          ? "TikTok connections aren't switched on at this end yet. Your numbers stand as they are until they can be checked, and that is on Nspiire rather than you."
          : null;

  const aside =
    tiktokAside ??
    (typeof error === "string" && ERRORS[error]
      ? ERRORS[error]
      : typeof skipped === "string" && skipped
        ? `Okay — ${skipped} skipped.`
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
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/creator/work" className="text-base underline underline-offset-4">
          Your work
          {owedCuts > 0 && (
            <span className="text-neutral-500"> · {owedCuts} waiting on you</span>
          )}
        </Link>
        <form action={creatorSignOut} className="ml-auto">
          <button
            type="submit"
            className="text-base text-neutral-500 underline underline-offset-4"
          >
            Sign out
          </button>
        </form>
      </header>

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

          {/* Brands who came looking. Distinct from the built shortlist:
              somebody asked for THEM, which is a different and better signal. */}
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
              creator chooses here, which is why it sits above the shortlist
              Nspiire assembled. */}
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

          {/* The email exists: the creator approves the WORDS, and can edit
              them first. What they submit is what gets stored. This is the
              one thing on the page that is actually waiting on them, so it
              sits above the shortlist rather than somewhere inside it. */}
          {toRead.length > 0 && (
            <Section
              title={toRead.length === 1 ? "Read this before it goes" : "Read these before they go"}
              intro="Change anything you don't like. What goes out is exactly what you approve, nothing else."
            >
              <ul className="flex flex-col gap-4">
                {toRead.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800"
                  >
                    <p className="text-lg font-medium">{brandName(o.brand.name)}</p>
                    <p className="mt-1 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                      {oneLiner(o)}
                    </p>
                    <form action={creatorApproveOutreach} className="mt-4">
                      <input type="hidden" name="opportunityId" value={o.id} />
                      <label className="flex flex-col gap-2">
                        <span className="text-sm text-neutral-500">Subject</span>
                        <input
                          name="subject"
                          defaultValue={o.draftSubject ?? ""}
                          className="rounded-xl border border-neutral-300 px-4 py-3 text-base dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </label>
                      <label className="mt-3 flex flex-col gap-2">
                        <span className="text-sm text-neutral-500">Message</span>
                        <textarea
                          name="body"
                          defaultValue={o.draftBody ?? ""}
                          rows={10}
                          className="rounded-xl border border-neutral-300 px-4 py-3 text-base leading-snug dark:border-neutral-700 dark:bg-neutral-900"
                        />
                      </label>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <SubmitButton pending="Approving…">Approve this message</SubmitButton>
                      </div>
                    </form>
                    <form action={creatorDeclineOutreach} className="mt-3">
                      <input type="hidden" name="opportunityId" value={o.id} />
                      <input type="hidden" name="brandName" value={brandName(o.brand.name)} />
                      <button
                        type="submit"
                        className="text-sm text-neutral-500 underline underline-offset-4"
                      >
                        Actually, skip {brandName(o.brand.name)}
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section
            title="Brands found for you"
            intro={
              shortlist.length === 0
                ? "Nothing new right now. Nspiire keeps looking."
                : oneAmount != null
                  ? `For ${withArticle((oneFormat || "this format").toLowerCase())} the ask is ${formatMoney(oneAmount)}. Nothing is written or sent until you say so.`
                  : "Nothing is written or sent until you say so."
            }
          >
            {shown.length > 0 && (
              <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {shown.map((o, index) => {
                  const a = adviceByFormat.get(o.suggestedFormat ?? "");
                  const priceHere = a && a.amountCents != null && oneAmount == null;
                  return (
                    <li key={o.id} className="px-5 py-5">
                      {index === 0 && (
                        <p className="mb-1 text-sm font-medium uppercase tracking-[0.16em] text-[var(--logo-accent)]">
                          Top pick
                        </p>
                      )}
                      <p className="text-lg font-medium">{brandName(o.brand.name)}</p>

                      {/* One line, and only one. A shortlist you have to read
                          four paragraphs of is a shortlist nobody decides on. */}
                      <p className="mt-1 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                        {oneLiner(o)}
                      </p>

                      {priceHere && (
                        <p className="mt-3 text-base">
                          Ask{" "}
                          <span className="font-semibold tabular-nums">{formatMoney(a!.amountCents)}</span>
                          {o.suggestedFormat ? ` for ${o.suggestedFormat.toLowerCase()}` : ""}.
                        </p>
                      )}
                      {a && a.amountCents == null && (
                        <p className="mt-3 text-base text-neutral-500">
                          No rate set for {o.suggestedFormat || "this format"} yet.
                        </p>
                      )}

                      {/* Everything behind the one line — why them, where it
                          comes from, and how the number was reached — sits
                          behind one press. */}
                      <details className="mt-3">
                        <summary className="cursor-pointer text-base text-neutral-500 underline underline-offset-4">
                          Why them, and what to ask for
                        </summary>
                        {o.rationale && (
                          <p className="mt-3 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                            {o.rationale}
                          </p>
                        )}
                        {o.evidence && (
                          <p className="mt-2 text-sm leading-snug text-neutral-500">
                            <span className="font-medium">Where this comes from: </span>
                            {o.evidence}
                          </p>
                        )}
                        {a && (
                          <p className="mt-3 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                            {adviceForCreator(a, {
                              format: o.suggestedFormat ?? "",
                              usageDays: windows.usageDays,
                              exclusivityDays: windows.exclusivityDays,
                            }).join(" ")}
                          </p>
                        )}
                      </details>

                      <div className="mt-4 flex flex-wrap gap-3">
                        <form action={creatorPreviewOutreach}>
                          <input type="hidden" name="opportunityId" value={o.id} />
                          <SubmitButton pending="Writing the email…">Pursue this deal</SubmitButton>
                        </form>
                        <form action={creatorDeclineOutreach}>
                          <input type="hidden" name="opportunityId" value={o.id} />
                          <input type="hidden" name="brandName" value={brandName(o.brand.name)} />
                          <SubmitButton variant="secondary" pending="Skipping…">
                            Not interested
                          </SubmitButton>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {remaining > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link
                  href={`/creator?show=${limit + SHORTLIST_BATCH}`}
                  className={arch("secondary", "md")}
                >
                  Show me {Math.min(SHORTLIST_BATCH, remaining) === 1 ? "one" : Math.min(SHORTLIST_BATCH, remaining) === 2 ? "two" : "three"} more
                </Link>
                <span className="text-base text-neutral-500">
                  {remaining} more when you want {remaining === 1 ? "it" : "them"}.
                </span>
              </div>
            )}
          </Section>

          {/* Out of the creator's hands. Kept for the record, kept small. */}
          {approved.length > 0 && (
            <Section title="With Nspiire now" intro="You said yes to these. Nspiire takes it from here.">
              <ul className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {approved.map((o) => (
                  <li key={o.id} className="px-5 py-4">
                    <p className="text-base font-medium">{brandName(o.brand.name)}</p>
                    {o.draftBody && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-sm text-neutral-500">
                          See what you approved
                        </summary>
                        <p className="mt-2 text-sm font-medium">{o.draftSubject}</p>
                        <p className="mt-1 whitespace-pre-wrap text-sm leading-snug text-neutral-500">
                          {o.draftBody}
                        </p>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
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
                {creator.standing === "FREE_BY_REACH" ? (
                  <>
                    Free, and nothing to set up — Nspiire is free with{" "}
                    {HOUSE_LINE}
                    {membershipBest?.followerCount != null && (
                      <>
                        , and you have{" "}
                        {membershipBest.followerCount.toLocaleString("en-US")}{" "}
                        on {platformLabel(membershipBest.platform)}
                      </>
                    )}
                    .
                  </>
                ) : creator.standing === "PAID" ? (
                  <>
                    Paid up. Membership is {membershipPrice()} a month while
                    your accounts are under {HOUSE_LINE} — clear that line and
                    it goes back to free.
                  </>
                ) : BILLING_OPEN ? (
                  <>
                    Your accounts are under {HOUSE_LINE}, so membership is{" "}
                    {membershipPrice()} a month.
                  </>
                ) : (
                  <>
                    Your accounts are under {HOUSE_LINE}, so membership will be{" "}
                    {membershipPrice()} a month — but we haven&apos;t opened
                    subscriptions yet, so there is nothing to pay and nothing
                    is missing.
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
  // A deal born from the advisor still carries its note, and has not been
  // touched since: these are the same terms the creator saw on the shortlist.
  const asShown =
    d.state === "PITCHED" && terms.notes.startsWith("Proposed by the terms advisor");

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
          ) : asShown ? (
            <p className="mb-3 text-base text-neutral-500">
              Same as what you saw before you approved the outreach. Say yes
              once more and it goes to them.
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
 * Scout sometimes files a brand as "Aroma Academy (wine aroma training kits)".
 * The name is the name; the bracket is a description, and it belongs on the
 * one-liner, not wrapped across two lines above it.
 */
function brandName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}

function brandDescriptor(name: string): string | null {
  const m = name.match(/\(([^)]*)\)\s*$/);
  return m ? m[1].trim() : null;
}

/**
 * The one line under the name. Scout's summary when there is one; the
 * bracketed descriptor from the name when there is not; the first sentence of
 * the rationale as a last resort, for opportunities that predate both.
 */
function oneLiner(o: {
  brand: { name: string; summary: string | null };
  rationale: string | null;
}): string {
  if (o.brand.summary) return o.brand.summary;
  const descriptor = brandDescriptor(o.brand.name);
  if (descriptor) return descriptor.charAt(0).toUpperCase() + descriptor.slice(1) + ".";
  return firstSentence(o.rationale);
}

/** "a dedicated video", "an integration". */
function withArticle(noun: string): string {
  return `${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;
}

function firstSentence(text: string | null): string {
  if (!text) return "";
  const cut = text.match(/^.*?[.!?](\s|$)/);
  return (cut ? cut[0] : text).trim();
}
