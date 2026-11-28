import type { BrandWash } from "@/lib/calls/poster";
import Link from "next/link";
import { ConsoleNav } from "@/components/ConsoleNav";
import { Poster } from "@/components/CallPoster";
import { SubmitButton } from "@/components/SubmitButton";
import { requireOperator } from "@/lib/auth/operator";
import { hasDatabase, prisma } from "@/lib/prisma";
import { NotConnected } from "@/app/deals/ui";
import { callMeta, closesIn, posterSeed, spotsLine } from "@/lib/calls/poster";
import { payParts } from "@/lib/calls/match";
import {
  effectiveRequirements,
  requirementsLine,
} from "@/lib/creators/standing";
import { lookbookHost, normalizeLookbookUrl } from "@/lib/calls/lookbook";
import { declinePendingCall, publishPendingCall } from "./actions";

export const dynamic = "force-dynamic";

const LABELS: Record<string, string> = {
  PENDING: "Waiting on you",
  OPEN: "Live",
  CLOSED: "Closed",
  DECLINED: "Declined",
};

/**
 * Calls, as the operator sees them.
 *
 * The queue is the point: a PENDING call is a stranger's broadcast waiting for
 * a human to read it, and this is where that happens. Publishing one also
 * approves the account that wrote it — vetting the words and vetting the
 * company is the same judgement, made once.
 */
export default async function CallsConsolePage() {
  await requireOperator("/calls");

  if (!hasDatabase) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10">
        <ConsoleNav current="/calls" />
        <NotConnected />
      </main>
    );
  }

  const calls = await prisma.call.findMany({
    include: {
      brandAccount: {
        select: {
          companyName: true,
          email: true,
          membership: true,
          website: true,
          brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true, themeInk: true } },
        },
      },
      brief: { select: { artistName: true, trackUrl: true } },
      _count: { select: { applications: true } },
    },
    // Waiting on a human first, then newest.
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  const pending = calls.filter((c) => c.status === "PENDING");
  const rest = calls.filter((c) => c.status !== "PENDING");

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
      <ConsoleNav current="/calls" />

      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Calls
      </h1>
      <p className="mt-3 text-lg leading-snug text-neutral-500">
        {pending.length === 0
          ? "Nothing waiting. A call from an unapproved account lands here before any creator sees it."
          : `${pending.length} waiting to go out. Every creator sees these, so read them first.`}
      </p>

      {pending.length > 0 && (
        <ul className="mt-10 flex flex-col gap-10">
          {pending.map((c) => (
            <li key={c.id}>
              <Card call={c} />
              <div className="mt-4 flex flex-wrap items-start gap-3">
                <form action={publishPendingCall}>
                  <input type="hidden" name="callId" value={c.id} />
                  <SubmitButton pending="Putting it out…">
                    Put it out
                  </SubmitButton>
                </form>
                <form
                  action={declinePendingCall}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input type="hidden" name="callId" value={c.id} />
                  <input
                    name="note"
                    placeholder="Why not? (they see this)"
                    className="rounded-xl border border-neutral-300 px-4 py-2.5 text-base dark:border-neutral-700 dark:bg-neutral-900"
                  />
                  <SubmitButton variant="secondary" pending="Declining…">
                    Turn it down
                  </SubmitButton>
                </form>
              </div>
              {c.brandAccount.membership === "PENDING" && (
                <p className="mt-3 text-base text-neutral-500">
                  {c.brandAccount.companyName} is still on the interest list.
                  Putting this out makes them a member.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {rest.length > 0 && (
        <section className="mt-16">
          <h2 className="text-base font-medium uppercase tracking-wide text-neutral-400">
            Everything else
          </h2>
          <ul className="mt-4 divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {rest.map((c) => (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-lg font-medium">{c.title}</span>
                  <span className="shrink-0 text-sm text-neutral-500">
                    {LABELS[c.status]}
                    {c._count.applications > 0 &&
                      ` · ${c._count.applications} ${c._count.applications === 1 ? "hand" : "hands"}`}
                  </span>
                </div>
                <p className="mt-1 text-base text-neutral-500">
                  {c.brandAccount.companyName}
                  {c.status === "OPEN" && closesIn(c.closesAt)
                    ? ` · ${closesIn(c.closesAt)}`
                    : ""}
                </p>
                {c.reviewNote && (
                  <p className="mt-1 text-sm text-neutral-500">
                    You said: {c.reviewNote}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/* The call itself, shown the way a creator will see it — reviewing a
   paraphrase of a broadcast is not reviewing the broadcast. */
function Card({
  call,
}: {
  call: {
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
    deliverables: string | null;
    lookbookUrl: string | null;
    requirements: unknown;
    visibility: string;
    spots: number | null;
    closesAt: Date | null;
    brandAccount: {
      companyName: string;
      email: string;
      website: string | null;
      brand: ({ logoSvg: string | null } & BrandWash) | null;
    };
    brief: { artistName: string; trackUrl: string } | null;
  };
}) {
  const meta = callMeta(call);
  const spots = spotsLine(call.spots, 0);
  const lookbook = normalizeLookbookUrl(call.lookbookUrl);
  // Who this call can actually reach, on the one screen where a human decides
  // whether it goes out to everybody. A call nobody on the roster can answer
  // is worth seeing before it is published, not after.
  const wants = requirementsLine(effectiveRequirements(call.requirements));

  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-neutral-200 dark:border-neutral-800">
      <Poster
        seed={posterSeed(call)}
        company={call.brandAccount.companyName}
        logoSvg={call.brandAccount.brand?.logoSvg}
        brand={call.brandAccount.brand}
        headline={call.title}
        format={call.format}
        pay={payParts(call)}
      />
      <div className="px-6 py-6">
        <h3 className="font-display text-2xl font-medium tracking-tight">
          {call.title}
        </h3>
        <p className="mt-2 text-base leading-snug text-neutral-600 dark:text-neutral-300">
          {call.looking}
        </p>
        {call.deliverables && (
          <p className="mt-2 text-base leading-snug text-neutral-500">
            {call.deliverables}
          </p>
        )}
        {call.brief && (
          <p className="mt-2 text-base text-neutral-500">
            Song:{" "}
            <a
              href={call.brief.trackUrl}
              className="underline underline-offset-4"
              rel="noreferrer"
            >
              {call.brief.artistName}
            </a>
          </p>
        )}
        {/* Worth opening before approving a call: a lookbook is the quickest
            read on whether a brand is a real shop with real stock. */}
        {lookbook && (
          <p className="mt-2 text-base text-neutral-500">
            Lookbook:{" "}
            <a
              href={lookbook}
              target="_blank"
              className="underline underline-offset-4"
              rel="noreferrer"
            >
              {lookbookHost(lookbook) ?? lookbook}
            </a>
          </p>
        )}
        <p className="mt-2 text-base text-neutral-500">
          Answerable by creators with {wants}
          {call.visibility === "QUALIFIED"
            ? " · shown only to them"
            : " · public, including to visitors"}
        </p>
        {(meta || spots) && (
          <p className="mt-4 text-base text-neutral-500">
            {[meta, spots].filter(Boolean).join("  ·  ")}
          </p>
        )}
        <p className="mt-4 text-sm text-neutral-500">
          {call.brandAccount.email}
          {call.brandAccount.website && (
            <>
              {" · "}
              <Link
                href={call.brandAccount.website}
                className="underline underline-offset-4"
                rel="noreferrer"
              >
                {call.brandAccount.website}
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
