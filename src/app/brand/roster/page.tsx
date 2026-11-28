import Link from "next/link";
import { ConsoleHeader } from "@/components/BrandMark";
import { ConsoleSubmit } from "@/components/Console";
import { FIELD } from "@/components/console-ui";
import { prisma } from "@/lib/prisma";
import { requireActiveBrand } from "@/lib/auth/brand";
import { formatCount, formatRate, parseMetrics } from "@/lib/creators/metrics";
import { accountIsProven, provenFirst } from "@/lib/tiktok/identity";
import { brandExpressInterest, brandSignOut } from "../actions";

export const dynamic = "force-dynamic";

const field =
  FIELD;

/**
 * The roster.
 *
 * What a brand does NOT see here, on purpose: rate cards and floor rates. That
 * is the creator's negotiating position, and handing it to the counterparty
 * before a conversation starts would gut the leverage Nspiire negotiates with
 * on their behalf. A brand sees who the creator is and how their audience
 * performs; the price is something Nspiire quotes.
 *
 * Nor does it show contact details. Interest is one-way until the creator
 * accepts, which is the same consent rule that governs outreach in the other
 * direction.
 *
 * A manager or label picks which song the ask is about, so the creator is
 * told what they would be using rather than just who is asking.
 */
export default async function RosterPage() {
  const account = await requireActiveBrand();
  const music = account.kind === "MUSIC";

  const [creators, interests, briefs] = await Promise.all([
    prisma.creator.findMany({
      // Consent first, completeness second. listedOnRoster is the creator
      // saying brands may find them; the rest is that a half-set-up account is
      // not a pitch and listing one wastes everybody's time.
      where: {
        listedOnRoster: true,
        niche: { not: null },
        socials: { some: {} },
      },
      include: { socials: true },
      orderBy: { name: "asc" },
    }),
    prisma.brandInterest.findMany({
      where: { brandAccountId: account.id },
      include: { brief: { select: { artistName: true } } },
    }),
    music
      ? prisma.soundBrief.findMany({
          where: { brandAccountId: account.id },
          orderBy: { createdAt: "desc" },
          select: { id: true, artistName: true, mood: true },
        })
      : Promise.resolve([]),
  ]);
  const byCreator = new Map(interests.map((i) => [i.creatorId, i]));

  return (
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:py-12">
      <ConsoleHeader
        className="mb-10"
        name={account.companyName}
        svg={account.brand?.logoSvg}
        markHref="/brand"
        right={
          <form action={brandSignOut}>
            <button
              type="submit"
              className="text-sm text-[var(--ink-soft)] underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
            >
              Sign out
            </button>
          </form>
        }
      />

      <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        The roster
      </h1>
      <p className="mt-3 text-base leading-snug text-[var(--ink-soft)]">
        {music
          ? "Say whose videos a song belongs in and it gets passed on. They decide whether to open a conversation, and nothing reaches them until they say yes."
          : "Say who interests you and it gets passed on. They decide whether to open a conversation — nothing reaches them until they say yes."}
      </p>
      {music && briefs.length === 0 && (
        <p className="mt-3 text-base text-[var(--ink-soft)]">
          You haven&apos;t added a song yet.{" "}
          <Link href="/brand" className="underline underline-offset-4">
            Add one
          </Link>{" "}
          and come back.
        </p>
      )}

      {creators.some((c) => !provenFirst(c.socials).some(accountIsProven)) && (
        <p className="mt-3 text-base leading-snug text-[var(--ink-soft)]">
          Where a handle reads “unconfirmed”, the platform has not yet told us
          that account belongs to the person on this roster. Nspiire does not
          pay anybody out against an unconfirmed handle.
        </p>
      )}

      <ul className="mt-8 flex flex-col gap-4">
        {creators.length === 0 && (
          <li className="rounded-xl border border-[var(--line)] px-5 py-4 text-base text-[var(--ink-soft)]">
            Nobody on the roster yet.
          </li>
        )}
        {creators.map((c) => {
          const s = provenFirst(c.socials)[0];
          const m = parseMetrics(s?.metrics);
          const interest = byCreator.get(c.id);
          const first = c.name.split(" ")[0];
          const about = interest?.brief ? ` about ${interest.brief.artistName}'s song` : "";
          return (
            <li
              key={c.id}
              className="rounded-xl border border-[var(--line)] px-5 py-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-lg font-medium">{c.name}</span>
                {s && (
                  <span className="text-sm text-[var(--ink-soft)]">
                    @{s.handle}
                    {/* The handle is what a brand decides on, so a handle
                        nobody has confirmed must not arrive here looking like
                        one that has been. Said in the same breath as the
                        handle rather than as a badge somewhere else, because
                        a caveat a reader has to go and find is a caveat that
                        does not count. */}
                    {!accountIsProven(s) && (
                      <span className="text-[var(--ink-soft)]"> (unconfirmed)</span>
                    )}{" "}
                    · {formatCount(s.followerCount)} followers
                  </span>
                )}
              </div>
              {c.niche && (
                <p className="mt-2 text-base leading-snug text-[var(--ink)]">
                  {c.niche}
                </p>
              )}

              <dl className="mt-3 grid grid-cols-3 gap-3 text-base">
                <div>
                  <dt className="text-sm text-[var(--ink-soft)]">Avg views</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {formatCount(m.avgViews)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-[var(--ink-soft)]">Eng / views</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {formatRate(m.engagementRateByViews)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-[var(--ink-soft)]">Posts sampled</dt>
                  <dd className="mt-0.5 font-medium tabular-nums">
                    {m.sampleSize || "—"}
                  </dd>
                </div>
              </dl>

              {interest?.status === "ACCEPTED" ? (
                <p className="mt-4 text-base font-medium text-[var(--logo-accent)]">
                  {first} accepted{about} — a conversation is open.
                </p>
              ) : interest?.status === "DECLINED" ? (
                <p className="mt-4 text-base text-[var(--ink-soft)]">
                  Not a fit right now.
                </p>
              ) : interest ? (
                <p className="mt-4 text-base text-[var(--ink-soft)]">
                  Interest passed on{about} — waiting on {first}.
                </p>
              ) : music && briefs.length === 0 ? null : (
                <form action={brandExpressInterest} className="mt-4 flex flex-col gap-3">
                  <input type="hidden" name="creatorId" value={c.id} />
                  {music && briefs.length === 1 && (
                    <input type="hidden" name="briefId" value={briefs[0].id} />
                  )}
                  {music && briefs.length > 1 && (
                    <select name="briefId" required aria-label="Which song" className={field}>
                      {briefs.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.artistName}
                          {b.mood ? ` — ${b.mood}` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    name="note"
                    placeholder={
                      music
                        ? "Anything about the song or the video? (optional)"
                        : "What have you got in mind? (optional)"
                    }
                    className={field}
                  />
                  <ConsoleSubmit pending="Passing it on…" className="self-start">
                    {music ? "Ask them to use it" : "I'm interested"}
                  </ConsoleSubmit>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      </div>
    </main>
  );
}
