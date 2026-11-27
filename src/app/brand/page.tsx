import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { OUTLINE, SOLID } from "@/components/Console";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { closesIn, isClosed } from "@/lib/calls/poster";
import { spendOf } from "@/lib/calls/reach";
import { formatMoney } from "@/lib/deals/terms";
import { addSoundBrief, brandSignOut } from "./actions";
import { SoundBriefFields } from "./sound-brief-fields";

export const dynamic = "force-dynamic";

/**
 * Where a brand, or a manager, lands.
 *
 * This page answers one question — what is waiting on me — and the answer is
 * different on three different days: somebody has put their hand up, a call is
 * out and quiet, or nothing has been posted yet. It used to read the same on
 * all three, with a live campaign reduced to a grey footnote under an
 * invitation to start another one. Now the campaign is the page.
 *
 * Signing in and being a member are different things, so the other states live
 * here too: applied, waiting, or turned down.
 *
 * Set on white in the console palette (see .console in globals.css), with no
 * agent speaking. The creator side is where Iris has a voice; a brand looking
 * at its own money wants a dashboard, not a conversation.
 */
export default async function BrandHomePage(props: PageProps<"/brand">) {
  const account = await requireBrandAccount();
  const { error } = await props.searchParams;
  const music = account.kind === "MUSIC";

  // Every call this company has out, with enough of each one to say where it
  // stands without opening it. The campaign room does the same arithmetic in
  // more detail; this is the one-line version of it.
  const calls = await prisma.call.findMany({
    where: { brandAccountId: account.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      spots: true,
      closesAt: true,
      budgetCents: true,
      postingWindow: true,
      applications: { select: { status: true, offerCents: true } },
    },
  });

  // Still taking hands. A call whose window has run out is history even if
  // nobody has closed it, which is why this asks isClosed rather than status.
  const live = calls
    .filter((c) => !isClosed(c))
    .map((c) => {
      const raised = c.applications.filter((a) => a.status === "RAISED").length;
      const chosen = c.applications.filter((a) => a.status === "CHOSEN");
      const spend = spendOf(c.budgetCents, chosen);
      return {
        id: c.id,
        title: c.title,
        raised,
        spots: c.spots,
        filled: chosen.length,
        spend,
        meta: [closesIn(c.closesAt), c.postingWindow].filter(Boolean) as string[],
      };
    });

  const handsUp = live.reduce((n, c) => n + c.raised, 0);
  // Where "pick your cast" should land: the call with people actually waiting.
  const busiest = live
    .filter((c) => c.raised > 0)
    .sort((a, b) => b.raised - a.raised)[0];

  // Cuts waiting on this company. Only the latest version of a deal can still
  // be PENDING, so this is a straight count rather than a grouping.
  const toReview = account.brandId
    ? await prisma.submission.count({
        where: { status: "PENDING", deal: { brandId: account.brandId } },
      })
    : 0;

  const briefs = music
    ? await prisma.soundBrief.findMany({
        where: { brandAccountId: account.id },
        include: { _count: { select: { interests: true } } },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return (
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:py-12">
        <header className="flex items-center gap-x-4 border-b border-[var(--line)] pb-5">
          <Link href="/" aria-label="Nspiire home page" className="shrink-0">
            <LogoMark size={30} />
          </Link>
          <span className="truncate font-display text-lg font-medium">
            {account.companyName}
          </span>
          <form action={brandSignOut} className="ml-auto shrink-0">
            <button
              type="submit"
              className="text-sm text-[var(--ink-soft)] underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
            >
              Sign out
            </button>
          </form>
        </header>

        {account.membership === "ACTIVE" ? (
          <>
            {/* The headline is the state, not a greeting. A number this large
                is the whole point of the page when it is not zero. */}
            <section className="pt-10 sm:pt-14">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--orange)]">
                {handsUp > 0
                  ? "Waiting on you"
                  : live.length > 0
                    ? "Out now"
                    : "Your campaigns"}
              </p>
              <h1 className="mt-3 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
                {handsUp > 0 ? (
                  <>
                    <span className="text-[var(--orange)]">{handsUp}</span>{" "}
                    {handsUp === 1 ? "hand" : "hands"} up.
                  </>
                ) : live.length > 0 ? (
                  "Your call is out."
                ) : (
                  "Nothing out yet."
                )}
              </h1>
              <p className="mt-4 max-w-xl text-lg leading-snug text-[var(--ink-soft)]">
                {handsUp > 0
                  ? "These creators put themselves forward. Say yes or no, and the ones you take get terms."
                  : live.length > 0
                    ? "Nobody has answered it yet. The moment somebody does, they'll be here."
                    : music
                      ? "Add a song and it goes to every creator on Nspiire — whoever wants it raises a hand, and you pick from them."
                      : "A call says what you're looking for and goes to every creator on Nspiire — whoever wants it raises a hand, and you pick from them. Or browse the roster and tell us who interests you."}
              </p>
            </section>

            {/* The campaigns themselves, before anything that asks them to
                start another one. */}
            {live.length > 0 && (
              <ul className="mt-10 flex flex-col gap-5">
                {live.map((c) => (
                  <li
                    key={c.id}
                    className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white"
                  >
                    <div className="h-1.5 bg-[var(--orange)]" />
                    <div className="px-6 py-6">
                      <Link
                        href={`/brand/calls/${c.id}`}
                        className="font-display text-2xl font-medium leading-snug tracking-tight transition-colors hover:text-[var(--orange)]"
                      >
                        {c.title}
                      </Link>
                      {c.meta.length > 0 && (
                        <p className="mt-2 text-base text-[var(--ink-soft)]">
                          {c.meta.join(" · ")}
                        </p>
                      )}

                      <div className="mt-6 rounded-xl bg-[var(--cream)] px-5 py-5">
                      <div className="flex flex-wrap items-end gap-x-10 gap-y-5">
                        <Figure
                          label="Hands up"
                          value={String(c.raised)}
                          tone={c.raised > 0 ? "orange" : "faint"}
                        />
                        <Figure
                          label="Cast"
                          value={
                            c.spots == null
                              ? String(c.filled)
                              : `${c.filled} of ${c.spots}`
                          }
                        />
                        <Figure
                          label={
                            c.spend.leftCents == null ? "Committed" : "Left to spend"
                          }
                          value={formatMoney(
                            c.spend.leftCents == null
                              ? c.spend.committedCents
                              : Math.max(c.spend.leftCents, 0),
                          )}
                          tone={
                            c.spend.leftCents != null && c.spend.leftCents < 0
                              ? "orange"
                              : "teal"
                          }
                        />
                      </div>

                      {/* One bar, and it is the only decoration on this page
                          that is also information. The cast had a bar too and
                          it said the same thing as the figure above it; money
                          is the one where the proportion tells you something
                          the fraction does not. */}
                      {c.spend.budgetCents != null && c.spend.budgetCents > 0 && (
                        <div className="mt-5">
                          <Meter
                            label="Committed"
                            right={`${formatMoney(c.spend.committedCents)} of ${formatMoney(c.spend.budgetCents)}`}
                            filled={c.spend.committedCents / c.spend.budgetCents}
                            color="var(--teal)"
                          />
                        </div>
                      )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Casting beats starting something new, so the primary action
                moves rather than sitting on "put out a call" forever. */}
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              {busiest ? (
                <>
                  <Link href={`/brand/calls/${busiest.id}`} className={SOLID}>
                    Pick your cast
                  </Link>
                  <Link href="/brand/calls/new" className={OUTLINE}>
                    Put out another
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/brand/calls/new" className={SOLID}>
                    Put out a call
                  </Link>
                  <Link href="/brand/roster" className={OUTLINE}>
                    Browse the roster
                  </Link>
                </>
              )}
            </div>

            {/* Somebody is waiting on them here too, so it reads as a job
                rather than navigation. */}
            {toReview > 0 && (
              <Link
                href="/brand/review"
                className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-[var(--sand)] bg-[var(--cream)] px-5 py-4 transition-colors hover:border-[var(--orange)]"
              >
                <span className="font-medium text-[var(--orange)]">
                  {toReview === 1 ? "One cut" : `${toReview} cuts`} to review
                </span>
                <span className="text-[var(--ink-soft)]">
                  Posted work waiting on your yes
                </span>
              </Link>
            )}

            <nav className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-base text-[var(--ink-soft)]">
              {calls.length > 0 && (
                <Link
                  href="/brand/calls"
                  className="underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
                >
                  {calls.length > live.length
                    ? `All your calls (${calls.length - live.length} closed)`
                    : "Your calls"}
                </Link>
              )}
              {busiest && (
                <Link
                  href="/brand/roster"
                  className="underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
                >
                  Browse the roster
                </Link>
              )}
            </nav>
          </>
        ) : account.membership === "DECLINED" ? (
          <Notice title="Not a fit right now">
            {account.decisionNote ||
              "We're not able to take this on at the moment. Reply to the email you signed up with if you think that's wrong."}
          </Notice>
        ) : account.membership === "CANCELLED" ? (
          <Notice title="Membership ended">
            {account.companyName}&apos;s access has been closed. Get in touch if
            you&apos;d like it back.
          </Notice>
        ) : (
          <>
            <section className="pt-10 sm:pt-14">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--orange)]">
                On the list
              </p>
              <h1 className="mt-3 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
                We&apos;re reading your application.
              </h1>
              <p className="mt-4 max-w-xl text-lg leading-snug text-[var(--ink-soft)]">
                You&apos;ll hear at {account.email} when there&apos;s{" "}
                {music
                  ? "a creator whose videos fit your songs."
                  : "a creator who fits what you described."}{" "}
                Nothing to pay, and nothing to do.
              </p>
            </section>

            <dl className="mt-10 grid gap-x-8 gap-y-6 rounded-2xl border border-[var(--line)] bg-[var(--cream)] px-6 py-6 text-base sm:grid-cols-2">
              <Field label="Company" value={account.companyName} />
              <Field
                label="Applied"
                value={account.appliedAt.toISOString().slice(0, 10)}
              />
              {account.lookingFor && (
                <div className="sm:col-span-2">
                  <Field label="Looking for" value={account.lookingFor} plain />
                </div>
              )}
              {account.budgetRange && (
                <Field label="Budget" value={account.budgetRange} />
              )}
              {account.timing && <Field label="Timing" value={account.timing} />}
            </dl>

            {/* Waiting on us is not a reason to sit still. Writing a call is
                open to every account; only PUBLISHING one waits for a read —
                see the note at the top of brand/calls/actions.ts. */}
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link href="/brand/calls/new" className={SOLID}>
                Put out a call
              </Link>
              {calls.length > 0 && (
                <Link href="/brand/calls" className={OUTLINE}>
                  Your calls
                </Link>
              )}
            </div>
            <p className="mt-4 max-w-xl text-base leading-snug text-[var(--ink-soft)]">
              You don&apos;t have to wait for the roster. Say what you&apos;re
              looking for and it goes in front of every creator here. We read
              the first one before it goes out; after that they&apos;re yours to
              post.
            </p>
          </>
        )}

        {/* The songs. Kept on the account page in every membership state, so a
            manager on the list can line up the next release while they wait. */}
        {music &&
          account.membership !== "DECLINED" &&
          account.membership !== "CANCELLED" && (
            <section className="mt-14">
              <h2 className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--ink-faint)]">
                Your songs
              </h2>
              <ul className="mt-4 divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)]">
                {briefs.length === 0 && (
                  <li className="px-6 py-5 text-base text-[var(--ink-soft)]">
                    No songs yet.
                  </li>
                )}
                {briefs.map((b) => (
                  <li key={b.id} className="px-6 py-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="font-display text-lg font-medium">
                        {b.artistName}
                      </span>
                      <span
                        className={
                          b._count.interests === 0
                            ? "text-sm text-[var(--ink-faint)]"
                            : "text-sm font-medium text-[var(--orange)]"
                        }
                      >
                        {b._count.interests === 0
                          ? "No asks yet"
                          : `${b._count.interests} creator${b._count.interests === 1 ? "" : "s"} asked`}
                      </span>
                    </div>
                    <p className="mt-1 break-all text-sm">
                      <a
                        href={b.trackUrl}
                        className="text-[var(--teal)] underline underline-offset-4"
                        rel="noreferrer"
                      >
                        {b.trackUrl}
                      </a>
                    </p>
                    <p className="mt-1 text-base text-[var(--ink-soft)]">
                      {[
                        b.mood ? `“${b.mood}”` : null,
                        b.videosWanted != null
                          ? `${b.videosWanted} video${b.videosWanted === 1 ? "" : "s"}`
                          : null,
                        b.postingWindow,
                        b.budgetRange,
                        b.releaseDate,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>

              <details className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--cream)] px-6 py-5">
                <summary className="cursor-pointer text-base text-[var(--ink-soft)]">
                  Add a song
                </summary>
                {error === "track" && (
                  <p className="mt-4 rounded-xl border border-[var(--orange)] bg-white px-5 py-4 text-base text-[var(--orange-deep)]">
                    We need the artist&apos;s name and a link to the song.
                  </p>
                )}
                <form action={addSoundBrief} className="mt-4 flex flex-col gap-4">
                  <SoundBriefFields compact />
                  <SubmitButton pending="Adding…" className="self-start">
                    Add this song
                  </SubmitButton>
                </form>
              </details>
            </section>
          )}
      </div>
    </main>
  );
}

/* --------------------------------------------------------------- the skin */

/** One number with its name over it. */
function Figure({
  label,
  value,
  tone = "ink",
}: {
  label: string;
  value: string;
  tone?: "ink" | "orange" | "teal" | "faint";
}) {
  const color =
    tone === "orange"
      ? "text-[var(--orange)]"
      : tone === "teal"
        ? "text-[var(--teal)]"
        : tone === "faint"
          ? "text-[var(--ink-faint)]"
          : "text-[var(--ink)]";
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-faint)]">
        {label}
      </p>
      <p className={`mt-1 font-display text-3xl font-medium ${color}`}>
        {value}
      </p>
    </div>
  );
}

/**
 * A bar that is also a sentence.
 *
 * Clamped at both ends: a brand is allowed to go over its own budget, and a
 * bar drawn at 140% would only break the layout — the figure beside it is
 * where going over gets said.
 */
function Meter({
  label,
  right,
  filled,
  color,
}: {
  label: string;
  right: string;
  filled: number;
  color: string;
}) {
  const pct = Math.round(Math.min(Math.max(filled, 0), 1) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium text-[var(--ink)]">{label}</span>
        <span className="text-[var(--ink-soft)]">{right}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
        <div
          className="h-full rounded-full"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  plain,
}: {
  label: string;
  value: string;
  plain?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-faint)]">
        {label}
      </dt>
      <dd className={`mt-1 ${plain ? "" : "font-medium"}`}>{value}</dd>
    </div>
  );
}

function Notice({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="pt-10 sm:pt-14">
      <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight">
        {title}
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-[var(--ink-soft)]">
        {children}
      </p>
    </section>
  );
}
