import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { Poster } from "@/components/CallPoster";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { formatCount, formatRate, parseMetrics } from "@/lib/creators/metrics";
import { callMeta, closesIn, posterSeed, spotsLine } from "@/lib/calls/poster";
import { chooseApplicant, closeCall, passApplicant } from "../actions";

export const dynamic = "force-dynamic";

/**
 * One call, and the hands that went up.
 *
 * What a brand sees about a creator here is what the roster shows: who they
 * are and how their audience performs, never a rate and never an email
 * address. Raising a hand is the creator volunteering their profile and their
 * note to this call — it is not a channel, and choosing them is what makes it
 * one.
 */
export default async function BrandCallPage(
  props: PageProps<"/brand/calls/[id]">,
) {
  const account = await requireBrandAccount();
  const { id } = await props.params;
  const { posted } = await props.searchParams;

  const call = await prisma.call.findFirst({
    // Scoped on the session's account, not just the id — a call id in the URL
    // must not open somebody else's applicants.
    where: { id, brandAccountId: account.id },
    include: {
      brandAccount: { select: { companyName: true } },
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

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link
          href="/brand/calls"
          className="text-base underline underline-offset-4"
        >
          Your calls
        </Link>
      </header>

      {posted && (
        <p className="mb-8 rounded-xl border border-neutral-200 px-5 py-4 text-base leading-snug dark:border-neutral-800">
          {call.status === "OPEN"
            ? "It's out. I'll tell you as hands go up."
            : "Got it — I'll read it and put it out. You'll hear from me today."}
        </p>
      )}

      <div className="overflow-hidden rounded-[1.75rem] border border-neutral-200 dark:border-neutral-800">
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          vibe={call.vibe}
          format={call.format}
          tall
        />
        <div className="px-6 py-7 sm:px-8">
          <h1 className="font-display text-3xl font-medium leading-tight tracking-tight sm:text-4xl">
            {call.title}
          </h1>
          <p className="mt-4 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
            {call.looking}
          </p>
          {call.deliverables && (
            <p className="mt-3 text-base leading-snug text-neutral-500">
              {call.deliverables}
            </p>
          )}
          {(meta || spots || closes) && (
            <p className="mt-5 text-base text-neutral-500">
              {[meta, spots, call.status === "OPEN" ? closes : null]
                .filter(Boolean)
                .join("  ·  ")}
            </p>
          )}
        </div>
      </div>

      {call.status === "DECLINED" && (
        <p className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-base leading-snug text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {call.reviewNote ||
            "I'm not putting this one out. Reply to the email you signed up with and we'll sort it."}
        </p>
      )}

      {chosen.length > 0 && (
        <Section title="You picked">
          <ul className="flex flex-col gap-4">
            {chosen.map((a) => (
              <li
                key={a.id}
                className="rounded-2xl border border-neutral-200 px-5 py-5 dark:border-neutral-800"
              >
                <Who creator={a.creator} />
                <p className="mt-3 text-base leading-snug text-[var(--logo-accent)]">
                  Both of you said yes. I&apos;ll come to you with terms.
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {call.status === "PENDING" ? (
        <Section title="Hands up">
          <p className="text-base leading-snug text-neutral-500">
            Nobody has seen it yet — it goes out once I&apos;ve read it.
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
              ? "They put themselves forward for this. Pick the ones you want and I'll take it from there."
              : chosen.length > 0
                ? "Nobody else waiting on you."
                : "Nobody yet. Calls usually take a day or two to find the right people."
          }
        >
          <ul className="flex flex-col gap-4">
            {raised.map((a) => (
              <li
                key={a.id}
                className="rounded-2xl border border-neutral-200 px-5 py-5 dark:border-neutral-800"
              >
                <Who creator={a.creator} />
                {a.note && (
                  <p className="mt-3 text-base leading-snug text-neutral-600 dark:text-neutral-300">
                    &ldquo;{a.note}&rdquo;
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-3">
                  <form action={chooseApplicant}>
                    <input type="hidden" name="applicationId" value={a.id} />
                    <input type="hidden" name="callId" value={call.id} />
                    <SubmitButton pending="Choosing…">Choose them</SubmitButton>
                  </form>
                  <form action={passApplicant}>
                    <input type="hidden" name="applicationId" value={a.id} />
                    <input type="hidden" name="callId" value={call.id} />
                    <SubmitButton variant="secondary" pending="Passing…">
                      Not this one
                    </SubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {call.status === "OPEN" && (
        <form action={closeCall} className="mt-12">
          <input type="hidden" name="callId" value={call.id} />
          <button
            type="submit"
            className="text-base text-neutral-500 underline underline-offset-4"
          >
            Close this call
          </button>
        </form>
      )}

      {call.status === "CLOSED" && (
        <div className="mt-12">
          <Link href="/brand/calls/new" className={arch("secondary", "md")}>
            Put out another
          </Link>
        </div>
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
      <h2 className="text-sm font-medium uppercase tracking-[0.16em] text-neutral-400">
        {title}
      </h2>
      {intro && (
        <p className="mt-2 text-base leading-snug text-neutral-500">{intro}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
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
    }[];
  };
}) {
  const s = creator.socials[0];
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
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-xl font-medium">{creator.name}</span>
        {s && <span className="text-base text-neutral-500">@{s.handle}</span>}
      </div>
      {facts.length > 0 && (
        <p className="mt-1 text-base text-neutral-500">{facts.join("  ·  ")}</p>
      )}
    </>
  );
}
