import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { looksRelevant } from "@/lib/calls/poster";
import { floorLine, lowestFloor, reachesFloor } from "@/lib/calls/match";

export const dynamic = "force-dynamic";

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
        brandAccount: { select: { companyName: true } },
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
            brandAccount: { select: { companyName: true } },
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
  const unanswered = open.filter((c) => !answered.has(c.id));
  const inRange = unanswered.filter((c) => reachesFloor(c, creator.guardrails));
  const underFloor = unanswered.length - inRange.length;
  const floor = lowestFloor(creator.guardrails);

  // Relevance decides the ORDER only, and it is a word match on the niche —
  // see looksRelevant(). Anything a creator has already answered comes out of
  // the feed entirely and sits in its own section above it.
  const fresh = inRange
    .map((c) => ({ call: c, forYou: looksRelevant(c, creator.niche) }))
    .sort((a, b) => Number(b.forYou) - Number(a.forYou));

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
              . I&apos;m still going out and finding brands for you either way.
            </p>
          ) : (
            <p className="mt-4 text-lg leading-snug text-neutral-500">
              Nothing open right now. I&apos;ll put new calls here as they come
              in, and I&apos;m still going out and finding brands for you in the
              meantime.
            </p>
          )
        ) : (
          <ul className={`${mine.length > 0 ? "mt-4" : ""} flex flex-col gap-8`}>
            {shown.map(({ call, forYou }) => (
              <CallCard
                key={call.id}
                call={call}
                href={`/creator/calls/${call.id}`}
                chosenCount={call._count.applications}
                forYou={forYou}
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
