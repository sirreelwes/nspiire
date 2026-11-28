import { requireOperator } from "@/lib/auth/operator";
import Link from "next/link";
import { arch } from "@/components/Button";
import { formatCount, formatRate, parseMetrics } from "@/lib/creators/metrics";
import { ConsoleNav } from "@/components/ConsoleNav";
import { prisma, hasDatabase } from "@/lib/prisma";
import { DEAL_FLOW, type DealState } from "@/lib/deals/stateMachine";
import { ASIDE, PIPELINE, STATE_LABELS } from "@/lib/deals/labels";
import { formatMoney, parseTerms, termsApprovalIsCurrent } from "@/lib/deals/terms";
import { readVerification, verdictLine } from "@/lib/content/verify";
import { payLine } from "@/lib/calls/match";
import { ErrorBanner } from "@/app/deals/ui";
import {
  convertHand,
  convertInterest,
  recheckPostedSubmission,
} from "./actions";

export const dynamic = "force-dynamic";
/** recheckPostedSubmission() calls TikTok from a server action — paged
 *  requests plus a possible token refresh. */
export const maxDuration = 60;

/** The four approval gates from ApprovalPolicySchema. The last two are
 *  hard rules — no creator setting turns them off. */
const GATES = [
  { key: "gateFirstOutreach", label: "First outreach to a brand", locked: false },
  { key: "gateOutsideGuardrails", label: "Anything outside guardrails", locked: true },
  { key: "gateContractSend", label: "Sending a contract", locked: false },
  { key: "gateMoney", label: "Money moving", locked: true },
] as const;

type Counts = Partial<Record<DealState, number>>;

/**
 * A mutual yes with no deal behind it yet.
 *
 * Two shapes reach the same place: a brand choosing a hand on its call, and a
 * creator accepting a brand that found them on the roster. Both told the other
 * side that Iris would come back with terms, so both are owed work — and until
 * this list existed, neither appeared anywhere an operator looks.
 */
type Waiting = {
  kind: "hand" | "interest";
  id: string;
  creatorId: string;
  creatorName: string;
  company: string;
  what: string;
  aside: string | null;
  decidedAt: Date | null;
};

/** How long this has been owed. Days, because hours would imply a promise. */
function agreedWhen(at: Date | null): string {
  if (!at) return "Agreed, date unknown";
  const days = Math.floor((Date.now() - at.getTime()) / 86_400_000);
  if (days <= 0) return "Agreed today";
  if (days === 1) return "Agreed yesterday";
  return `Agreed ${days} days ago`;
}

/* Onboarding is an OPERATOR action — it adds a creator to the roster — so it
   sits with the page title rather than in ConsoleNav, which is for moving
   between pages rather than doing things. */
const ONBOARD_BUTTON = arch("primary", "md");

async function load() {
  if (!hasDatabase) return { ready: false as const };
  try {
    const [grouped, creatorCount, recent, creators, hands, interests, posted, unfunded] =
      await Promise.all([
        prisma.deal.groupBy({ by: ["state"], _count: { _all: true } }),
        prisma.creator.count(),
        prisma.deal.findMany({
          orderBy: { updatedAt: "desc" },
          take: 8,
          include: { brand: true, creator: true },
        }),
        // Audience numbers live here now rather than on the creator's own page:
        // that page is a handshake, and a wall of stats above the shortlist made
        // it a report instead of a conversation.
        prisma.creator.findMany({
          orderBy: { name: "asc" },
          include: { socials: true },
        }),
        // `dealId: null` is the whole query: a chosen hand that has already
        // been converted is done, and nothing else distinguishes it.
        prisma.callApplication.findMany({
          where: { status: "CHOSEN", dealId: null },
          include: {
            creator: { select: { id: true, name: true } },
            call: {
              select: {
                id: true,
                title: true,
                payRange: true,
                payMinCents: true,
                payMaxCents: true,
                brandAccount: { select: { companyName: true } },
              },
            },
          },
        }),
        prisma.brandInterest.findMany({
          where: { status: "ACCEPTED", dealId: null },
          include: {
            creator: { select: { id: true, name: true } },
            brandAccount: { select: { companyName: true } },
            brief: { select: { artistName: true } },
          },
        }),
        // Content the brand approved and the creator has put live, on a deal
        // nobody has invoiced. The end of the content loop and the start of
        // the money one: the work is public, so there is something to bill
        // for. Oldest first, like the queue above — the longest-posted is the
        // longest unpaid.
        prisma.submission.findMany({
          where: {
            status: "ACCEPTED",
            postedUrl: { not: null },
            deal: {
              state: { notIn: ["INVOICED", "PAID", "RENEWAL_WATCH", "LOST"] },
            },
          },
          include: {
            deal: {
              select: {
                id: true,
                state: true,
                terms: true,
                creator: { select: { id: true, name: true } },
                brand: { select: { name: true } },
              },
            },
          },
          orderBy: { postedAt: "asc" },
        }),
        // Deals the creator has agreed to where no money has been committed.
        // The start of the money loop, and the one step nothing else prompts:
        // until a funding is opened the brand is never asked to pay, so the
        // creator sits approved and unable to begin. Oldest first.
        //
        // The approval is checked in code rather than here because it is a
        // fingerprint comparison, not a column — see termsApprovalIsCurrent.
        prisma.deal.findMany({
          where: {
            termsApprovedAt: { not: null },
            state: { notIn: ["PAID", "RENEWAL_WATCH", "LOST"] },
            fundings: { none: { status: { in: ["AWAITING", "FUNDED"] } } },
          },
          select: {
            id: true,
            terms: true,
            termsApprovedAt: true,
            termsApprovedFingerprint: true,
            creator: { select: { id: true, name: true } },
            brand: { select: { name: true } },
          },
          orderBy: { termsApprovedAt: "asc" },
          take: 25,
        }),
      ]);
    const counts: Counts = {};
    for (const g of grouped) counts[g.state as DealState] = g._count._all;

    // Oldest first: the one that has been owed longest is the most overdue,
    // which is the opposite of how every other list on this page is sorted.
    const waiting: Waiting[] = [
      ...hands.map((h) => {
        const pays = payLine(h.call);
        return {
          kind: "hand" as const,
          id: h.id,
          creatorId: h.creator.id,
          creatorName: h.creator.name,
          company: h.call.brandAccount.companyName,
          what: `chose them for “${h.call.title}”`,
          aside: pays ? `advertised ${pays}` : null,
          decidedAt: h.decidedAt,
        };
      }),
      ...interests.map((i) => ({
        kind: "interest" as const,
        id: i.id,
        creatorId: i.creator.id,
        creatorName: i.creator.name,
        company: i.brandAccount.companyName,
        what: i.brief
          ? `asked about ${i.brief.artistName}’s song, and they accepted`
          : "asked for them on the roster, and they accepted",
        aside: null,
        decidedAt: i.decidedAt,
      })),
    ].sort(
      (a, b) =>
        (a.decidedAt?.getTime() ?? Number.POSITIVE_INFINITY) -
        (b.decidedAt?.getTime() ?? Number.POSITIVE_INFINITY),
    );

    return {
      ready: true as const,
      counts,
      creatorCount,
      recent,
      creators,
      waiting,
      posted,
      // Only the ones whose approval still matches the terms on the deal. A
      // stale approval is a different problem with a different fix, and
      // putting it in a "ask the brand to pay" queue would invite somebody to
      // charge for terms the creator did not agree to.
      unfunded: unfunded.filter((d) => termsApprovalIsCurrent(d)),
    };
  } catch {
    // Schema not migrated yet, or the database is unreachable. Say so rather
    // than 500 — this page is the first thing you open during setup.
    return { ready: false as const, unreachable: true };
  }
}

export default async function DashboardPage(props: PageProps<"/dashboard">) {
  await requireOperator("/dashboard");

  const { error } = await props.searchParams;
  const data = await load();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:py-16">
      <ConsoleNav current="/dashboard" />

      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Dashboard
        </h1>
        {/* Invite, not onboard. The full form asks the operator to fill in
            someone else's niche, socials and rates from memory; this asks for
            an email and lets the creator do it themselves. The long form is
            still reachable from the invite page. */}
        <Link href="/creators/invite" className={ONBOARD_BUTTON}>
          Invite a creator
        </Link>
      </div>

      {!data.ready && (
        <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-5 py-4 text-base text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {"unreachable" in data && data.unreachable
            ? "Database unreachable, or the schema hasn't been migrated yet — run npx prisma migrate deploy."
            : "No DATABASE_URL set. Counts below are empty until Postgres is connected."}
        </p>
      )}

      {typeof error === "string" && <ErrorBanner message={error} />}

      {/* Above the pipeline on purpose. Counts are a report; this is the one
          thing on the page that somebody is actually waiting for, and it is
          not rendered at all when nothing is owed. */}
      {data.ready && data.waiting.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Waiting on you
          </h2>
          <p className="mt-2 text-base leading-snug text-neutral-500">
            Both sides said yes, and both were told that terms would come
            back to them. Making the deal opens it at{" "}
            <strong className="font-medium">Pitched</strong> with the
            advisor&apos;s number on it — the creator still has to approve those
            terms before a contract can go anywhere.
          </p>
          <ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {data.waiting.map((w) => (
              <li
                key={`${w.kind}:${w.id}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-base leading-snug">
                    <Link
                      href={`/creators/${w.creatorId}`}
                      className="font-medium underline underline-offset-4"
                    >
                      {w.creatorName}
                    </Link>
                    <span className="text-neutral-500">
                      {" — "}
                      {w.company} {w.what}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-neutral-500">
                    {agreedWhen(w.decidedAt)}
                    {w.aside ? ` · ${w.aside}` : ""}
                  </p>
                </div>
                <form
                  action={w.kind === "hand" ? convertHand : convertInterest}
                  className="shrink-0"
                >
                  <input
                    type="hidden"
                    name={w.kind === "hand" ? "applicationId" : "interestId"}
                    value={w.id}
                  />
                  <button type="submit" className={arch("primary", "md")}>
                    Make the deal
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* The money loop's first step. A deal sits here until somebody asks
          the brand for the money, and nothing else in the product surfaces
          that — the creator just waits. No button: opening a funding snapshots
          an amount and a fee rate, which belongs on the deal's own page next
          to the terms it is snapshotting. */}
      {data.ready && data.unfunded.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Agreed, nobody asked for the money
          </h2>
          <p className="mt-2 text-base leading-snug text-neutral-500">
            The creator approved these terms. Until the brand is asked to fund
            it, the creator can&apos;t start — open the deal and ask.
          </p>
          <ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {data.unfunded.map((d) => {
              const t = parseTerms(d.terms);
              return (
                <li
                  key={d.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4"
                >
                  <div className="min-w-0">
                    <p className="text-base font-medium">
                      {d.creator.name}{" "}
                      <span className="font-normal text-neutral-500">
                        · {d.brand.name}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-neutral-500">
                      {formatMoney(t.amountCents, t.currency)}
                      {t.format ? ` · ${t.format}` : ""}
                      {d.termsApprovedAt
                        ? ` · agreed ${d.termsApprovedAt.toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}`
                        : ""}
                    </p>
                  </div>
                  <Link
                    href={`/deals/${d.id}`}
                    className="text-sm underline underline-offset-4"
                  >
                    Open the deal
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* The content loop's last step. There is no button here on purpose:
          every deal state change goes through transition() so it lands in the
          DealTransition log, and that happens on the deal's own page. This is
          the signal that it is owed, not a shortcut past the state machine. */}
      {data.ready && data.posted.length > 0 && (
        <section className="mt-10">
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Posted, not invoiced
          </h2>
          <p className="mt-2 text-base leading-snug text-neutral-500">
            The brand approved the cut and the creator has put it live. What is
            owed now is the money — open the deal and move it on.
          </p>
          <ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {data.posted.map((s) => {
              const terms = parseTerms(s.deal.terms);
              return (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4"
                >
                  <div className="min-w-0">
                    <p className="text-base leading-snug">
                      <Link
                        href={`/creators/${s.deal.creator.id}`}
                        className="font-medium underline underline-offset-4"
                      >
                        {s.deal.creator.name}
                      </Link>
                      <span className="text-neutral-500">
                        {" — "}
                        {s.deal.brand.name}
                        {terms.amountCents
                          ? ` · ${formatMoney(terms.amountCents, terms.currency)}`
                          : ""}
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-neutral-500">
                      v{s.version} ·{" "}
                      <a
                        href={s.postedUrl ?? "#"}
                        className="underline underline-offset-4"
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        the post
                      </a>
                      {" · "}
                      {STATE_LABELS[s.deal.state as DealState] ?? s.deal.state}
                    </p>
                    {/* Whether the post is real is the thing to know before
                        invoicing for it, so it sits on the row rather than
                        behind the deal. */}
                    <p className="mt-1 text-sm text-neutral-500">
                      {verdictLine(readVerification(s.verification))}
                      {s.verifiedAt
                        ? ` · checked ${s.verifiedAt.toLocaleDateString()}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-3">
                    <form action={recheckPostedSubmission}>
                      <input type="hidden" name="submissionId" value={s.id} />
                      <button type="submit" className={arch("secondary", "md")}>
                        Check again
                      </button>
                    </form>
                    <Link
                      href={`/deals/${s.deal.id}`}
                      className={arch("primary", "md")}
                    >
                      Open the deal
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Deal pipeline
          </h2>
          {data.ready && (
            <span className="text-base text-neutral-500">
              {data.creatorCount} creator{data.creatorCount === 1 ? "" : "s"}
            </span>
          )}
        </div>

        <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {PIPELINE.map((state) => (
            <StageCard
              key={state}
              state={state}
              count={data.ready ? (data.counts[state] ?? 0) : 0}
            />
          ))}
        </ol>

        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {ASIDE.map((state) => (
            <StageCard
              key={state}
              state={state}
              count={data.ready ? (data.counts[state] ?? 0) : 0}
              muted
            />
          ))}
        </ul>
        <p className="mt-4 text-sm text-neutral-500">
          Every move between these is written through{" "}
          <code className="font-mono">transition()</code> and logged — that log
          is what the terms advisor learns from.
        </p>
      </section>

      <section className="mt-12">
        <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
          Creator audiences
        </h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
          {data.ready && data.creators.length > 0 ? (
            <table className="w-full min-w-[34rem] text-base">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-sm text-neutral-500 dark:border-neutral-800">
                  <th className="px-5 py-3 font-medium">Creator</th>
                  <th className="px-5 py-3 font-medium">Followers</th>
                  <th className="px-5 py-3 font-medium">Avg views</th>
                  <th className="px-5 py-3 font-medium">Eng / views</th>
                  <th className="px-5 py-3 font-medium">Source</th>
                  <th className="px-5 py-3 font-medium">On roster</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {data.creators.map((c) => {
                  const s = c.socials[0];
                  const m = parseMetrics(s?.metrics);
                  return (
                    <tr key={c.id}>
                      <td className="px-5 py-4">
                        <Link
                          href={`/creators/${c.id}`}
                          className="font-medium underline underline-offset-4"
                        >
                          {c.name}
                        </Link>
                        {s && (
                          <span className="block text-sm text-neutral-500">
                            @{s.handle}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4 tabular-nums">
                        {formatCount(s?.followerCount ?? null)}
                      </td>
                      <td className="px-5 py-4 tabular-nums">
                        {formatCount(m.avgViews)}
                      </td>
                      <td className="px-5 py-4 tabular-nums">
                        {formatRate(m.engagementRateByViews)}
                      </td>
                      <td className="px-5 py-4 text-sm text-neutral-500">
                        {/* Never let a hand-entered figure look synced. */}
                        {m.sampleSize === 0
                          ? "—"
                          : m.source === "tiktok-api"
                            ? "TikTok"
                            : "By hand"}
                      </td>
                      <td className="px-5 py-4 text-sm">
                        {/* Theirs to set, not the operator's. Shown here only
                            so it is obvious who brands can actually find. */}
                        {c.listedOnRoster ? (
                          <span className="font-medium text-[var(--logo-accent)]">
                            Listed
                          </span>
                        ) : (
                          <span className="text-neutral-500">Not listed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="px-5 py-4 text-base text-neutral-500">
              No creators yet.
            </p>
          )}
        </div>
      </section>

      <section className="mt-12 grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Approvals queue
          </h2>
          <div className="mt-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <p className="border-b border-neutral-200 px-5 py-4 text-base text-neutral-500 dark:border-neutral-800">
              No agent gates tripped. Specialists park here when one does.
            </p>
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {GATES.map((g) => (
                <li
                  key={g.key}
                  className="flex items-center justify-between gap-3 px-5 py-4 text-base"
                >
                  <span className="text-neutral-700 dark:text-neutral-300">
                    {g.label}
                    {g.locked && (
                      <span className="ml-2 rounded border border-neutral-300 px-2 py-0.5 text-[11px] uppercase tracking-wide text-neutral-500 dark:border-neutral-700">
                        always on
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums text-neutral-400">0</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Recent deals
          </h2>
          <div className="mt-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
            {data.ready && data.recent.length > 0 ? (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {data.recent.map((d) => (
                  <li key={d.id}>
                    <Link
                      href={`/deals/${d.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-4 text-base"
                    >
                      <span className="truncate">
                        {d.brand.name}
                        <span className="text-neutral-500">
                          {" · "}
                          {d.creator.name}
                        </span>
                      </span>
                      <span className="shrink-0 text-neutral-500">
                        {STATE_LABELS[d.state as DealState]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-base text-neutral-500">
                No deals yet. Scout is warming up —{" "}
                <Link href="/deals/new" className="underline underline-offset-4">
                  add one by hand
                </Link>{" "}
                in the meantime.
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

function StageCard({
  state,
  count,
  muted,
}: {
  state: DealState;
  count: number;
  muted?: boolean;
}) {
  const next = DEAL_FLOW[state];
  return (
    <li>
      <Link
        href={`/deals?state=${state}`}
        className={`block rounded-xl border px-4 py-5 ${
          muted
            ? "border-dashed border-neutral-200 dark:border-neutral-800"
            : "border-neutral-200 dark:border-neutral-800"
        }`}
        title={
          next.length
            ? `→ ${next.map((s) => STATE_LABELS[s]).join(", ")}`
            : "Terminal"
        }
      >
        <div className="text-3xl font-semibold tabular-nums">{count}</div>
        <div className="mt-1 text-sm text-neutral-500">
          {STATE_LABELS[state]}
        </div>
      </Link>
    </li>
  );
}
