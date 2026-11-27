import { ConsoleNav } from "@/components/ConsoleNav";
import { requireOperator } from "@/lib/auth/operator";
import Link from "next/link";
import { prisma, hasDatabase } from "@/lib/prisma";
import { parseMetrics, formatCount, formatRate } from "@/lib/creators/metrics";
import { NotConnected, ghostBtn, primaryBtn } from "@/app/deals/ui";
import { countBrandsWithoutSummary } from "@/lib/brands/summaries";
import { writeMissingBrandSummaries } from "@/app/brands/actions";
import { arch } from "@/components/Button";
import {
  approveCreatorApplication,
  declineCreatorApplication,
} from "./actions";

export const dynamic = "force-dynamic";

/* Writing summaries is one Claude call from this page's server action, and a
   model call outruns the platform's default function limit. */
export const maxDuration = 300;

export default async function CreatorsPage(props: PageProps<"/creators">) {
  await requireOperator("/creators");
  const { notice } = await props.searchParams;

  const [creators, missingSummaries] = hasDatabase
    ? await Promise.all([
        prisma.creator.findMany({
          include: { socials: true, _count: { select: { deals: true } } },
          orderBy: { createdAt: "desc" },
        }),
        countBrandsWithoutSummary(prisma),
      ])
    : [[], 0];

  // Applications first, and out of the roster list entirely. Someone who
  // applied an hour ago is a decision waiting to be made, not a creator —
  // leaving them in the list with everyone else is how an application sits
  // unanswered for a week behind a name that looks like all the others.
  const waiting = creators.filter((c) => c.membership === "PENDING");
  const roster = creators.filter((c) => c.membership !== "PENDING");

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:py-14">
      <ConsoleNav current="/creators" />
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Creators</h1>
        <Link href="/creators/invite" className={primaryBtn}>
          Invite a creator
        </Link>
      </div>

      {!hasDatabase && <NotConnected />}

      {typeof notice === "string" && notice && (
        <p className="mt-6 rounded-lg border border-neutral-200 px-4 py-3 text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
          {notice}
        </p>
      )}

      {/* Housekeeping for shortlists that predate Scout's one-line summary.
          Shown only while there is something to write, so it disappears once
          the roster is clean. */}
      {missingSummaries > 0 && (
        <form action={writeMissingBrandSummaries} className="mt-6 flex flex-wrap items-center gap-3">
          <span className="text-sm text-neutral-500">
            {missingSummaries} brand{missingSummaries === 1 ? "" : "s"} on creators&apos; shortlists
            {missingSummaries === 1 ? " has" : " have"} no one-line summary, so their cards show a
            rationale sentence instead.
          </span>
          <button type="submit" className={ghostBtn}>
            Write them now
          </button>
        </form>
      )}

      {/* The queue. Hidden when it is empty rather than showing "nothing
          here" every day of the week — the console is read at a glance, and a
          heading that is usually about nothing trains you to skip it. */}
      {waiting.length > 0 && (
        <>
          <h2 className="mt-10 text-base font-medium uppercase tracking-wide text-neutral-400">
            Applied, waiting on you
          </h2>
          <div className="mt-4 flex flex-col gap-4">
            {waiting.map((c) => {
              const primary = c.socials[0];
              const stored = parseMetrics(primary?.metrics);
              const followers =
                stored.followerCount ?? primary?.followerCount ?? null;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-lg font-medium">{c.name}</span>
                    <span className="text-sm text-neutral-500">
                      applied{" "}
                      {(c.appliedAt ?? c.createdAt).toISOString().slice(0, 10)}
                    </span>
                  </div>
                  <p className="mt-1 text-base text-neutral-500">
                    {c.email}
                    {primary
                      ? ` · ${primary.platform.toLowerCase()} @${primary.handle}`
                      : " · no account given"}
                    {followers != null
                      ? ` · ${formatCount(followers)} followers`
                      : ""}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <form action={approveCreatorApplication}>
                      <input type="hidden" name="creatorId" value={c.id} />
                      <button type="submit" className={arch("primary", "md")}>
                        Let them in
                      </button>
                    </form>
                    <form
                      action={declineCreatorApplication}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="creatorId" value={c.id} />
                      <input
                        name="note"
                        placeholder="Reason (they see this)"
                        className="rounded-xl border border-neutral-300 px-4 py-2.5 text-base dark:border-neutral-700 dark:bg-neutral-900"
                      />
                      <button type="submit" className={arch("secondary", "md")}>
                        Decline
                      </button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-8 rounded-xl border border-neutral-200 dark:border-neutral-800">
        {roster.length === 0 ? (
          <p className="px-4 py-6 text-sm text-neutral-500">
            No creators yet.
          </p>
        ) : (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {roster.map((c) => {
              const primary = c.socials[0];
              // Onboarding writes followerCount to its own column and leaves
              // metrics empty until a sync runs, so fall back to the column
              // rather than showing a dash for a number we already have.
              const stored = parseMetrics(primary?.metrics);
              const m = {
                ...stored,
                followerCount: stored.followerCount ?? primary?.followerCount ?? null,
              };
              return (
                <li key={c.id}>
                  <Link
                    href={`/creators/${c.id}`}
                    className="flex flex-col gap-1 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block truncate text-sm text-neutral-500">
                        {c.niche ?? "No niche"}
                        {primary ? ` · @${primary.handle}` : ""}
                        {m.source === "manual" && m.sampleSize > 0 && (
                          <span className="text-amber-700 dark:text-amber-500">
                            {" "}· metrics entered by hand
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm tabular-nums text-neutral-500">
                      {formatCount(m.followerCount)} followers ·{" "}
                      {formatRate(m.engagementRateByFollowers)} eng ·{" "}
                      {c._count.deals} deal{c._count.deals === 1 ? "" : "s"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
