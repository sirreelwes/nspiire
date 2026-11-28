import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { formatMoney, parseTerms } from "@/lib/deals/terms";
import { readVerification, verdictLine } from "@/lib/content/verify";
import { dealSplit, describeFee } from "@/lib/money/funding";
import {
  accountIsProven,
  provenFirst,
  type ProvableAccount,
} from "@/lib/tiktok/identity";
import { acceptCut, fundDeal, requestChanges } from "./actions";

export const dynamic = "force-dynamic";

/**
 * What the creators you chose have made, and your answer to it.
 *
 * One page, inline forms, no detail route: a brand reviewing a cut is doing
 * one of two things, and making them click into a page to do either would add
 * a step to the only part of this product where somebody is waiting on them.
 *
 * What a brand sees here is this deal and nothing around it: the creator they
 * chose, the cut, and the price already agreed. No rate card, no floor, no
 * other deal — the roster rules do not stop applying because a deal exists.
 */

const card =
  "rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800";
const field =
  "mt-2 w-full rounded-lg border border-neutral-300 bg-transparent px-4 py-3 text-base dark:border-neutral-700";
const label = "text-sm font-medium uppercase tracking-[0.16em] text-neutral-400";

export default async function BrandReviewPage(props: PageProps<"/brand/review">) {
  const account = await requireBrandAccount();
  const { error, accepted, asked, funded } = await props.searchParams;

  // No brandId means no deals: the column is set when a chosen hand becomes a
  // deal. Nothing to query, so nothing is queried.
  const submissions = account.brandId
    ? await prisma.submission.findMany({
        where: { deal: { brandId: account.brandId } },
        include: {
          deal: {
            select: {
              id: true,
              terms: true,
              creator: {
                select: {
                  name: true,
                  socials: {
                    // No `take: 1`: the biggest account is not necessarily
                    // the proven one, and provenFirst() needs the set to
                    // choose from. See lib/tiktok/identity.ts.
                    select: {
                      handle: true,
                      verifiedAt: true,
                      verifiedHandle: true,
                      followerCount: true,
                    },
                    orderBy: { followerCount: "desc" },
                  },
                },
              },
            },
          },
        },
        orderBy: { version: "desc" },
      })
    : [];

  // Latest cut per deal, with the earlier ones kept as history.
  const byDeal = new Map<string, typeof submissions>();
  for (const s of submissions) {
    byDeal.set(s.dealId, [...(byDeal.get(s.dealId) ?? []), s]);
  }
  const rows = [...byDeal.values()].map((cuts) => ({
    latest: cuts[0],
    history: cuts.slice(1),
    terms: parseTerms(cuts[0].deal.terms),
  }));

  const toReview = rows.filter((r) => r.latest.status === "PENDING");
  const waiting = rows.filter(
    (r) => r.latest.status === "ACCEPTED" && !r.latest.postedUrl,
  );
  const live = rows.filter(
    (r) => r.latest.status === "ACCEPTED" && r.latest.postedUrl,
  );
  const asking = rows.filter((r) => r.latest.status === "CHANGES_REQUESTED");

  // Deals waiting on this brand's money. Loaded separately from the cuts
  // because a deal that needs paying usually has no cut yet — that is the
  // whole point: the creator does not start until the money is committed.
  const unpaid = account.brandId
    ? await prisma.funding.findMany({
        where: { status: "AWAITING", deal: { brandId: account.brandId } },
        include: {
          deal: {
            select: { id: true, terms: true, creator: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: "asc" },
      })
    : [];

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/brand" className="text-base underline underline-offset-4">
          Your account
        </Link>
      </header>

      <div className="rule-accent" />
      <h1 className="mt-6 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Content to review
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        What the creators you picked have made. Say yes and they post it — or
        tell them what to change and they&apos;ll send another cut.
      </p>

      {error === "note" && (
        <Notice>
          Tell them what to change. A rejection with nothing written on it
          leaves them guessing.
        </Notice>
      )}
      {accepted && <Notice>Approved. They&apos;ll post it and log the link here.</Notice>}
      {asked && <Notice>Sent. They&apos;ll see your note and send another cut.</Notice>}

      {funded && (
        <Notice>
          Paid, and it&apos;s held at Stripe rather than passed on. It reaches
          them when the post is up and verified — and comes back to you if it
          never happens.
        </Notice>
      )}

      {/* First on the page when it applies, because it is the only thing here
          that someone else is blocked on. A creator cannot start until this
          is paid. */}
      {unpaid.length > 0 && (
        <section className="mt-12">
          <h2 className={label}>Waiting on you to fund</h2>
          <p className="mt-2 text-base leading-snug text-neutral-500">
            Nothing gets made until this is paid. The money sits at Stripe, not
            with us and not with the creator, and it only moves to them once
            the post is live and checked. If they never post, it comes back.
          </p>
          <div className="mt-4 flex flex-col gap-6">
            {unpaid.map((f) => {
              const t = parseTerms(f.deal.terms);
              // Broken out rather than shown as one total. A brand should
              // never first learn what the fee was from the amount it was
              // charged, and the button says the real number.
              const money = dealSplit(f.amountCents, f.creatorFeeBps, f.brandFeeBps);
              return (
                <div key={f.id} className={card}>
                  <p className="font-display text-xl font-medium">
                    {f.deal.creator.name}
                  </p>
                  <p className="mt-1 text-base text-neutral-500">
                    {formatMoney(money.dealCents, f.currency)}
                    {t.format ? ` · ${t.format}` : ""}
                  </p>
                  {t.deliverables && (
                    <p className="mt-3 text-base leading-snug text-neutral-500">
                      {t.deliverables}
                    </p>
                  )}
                  <dl className="mt-4 flex flex-col gap-1 border-t border-neutral-200 pt-3 text-base dark:border-neutral-800">
                    <div className="flex justify-between gap-4">
                      <dt className="text-neutral-500">
                        To {f.deal.creator.name}
                      </dt>
                      <dd>{formatMoney(money.dealCents, f.currency)}</dd>
                    </div>
                    {money.brandFeeCents > 0 && (
                      <div className="flex justify-between gap-4">
                        <dt className="text-neutral-500">
                          Nspiire fee ({describeFee(f.brandFeeBps)})
                        </dt>
                        <dd>{formatMoney(money.brandFeeCents, f.currency)}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-4 font-medium">
                      <dt>You pay</dt>
                      <dd>{formatMoney(money.chargedCents, f.currency)}</dd>
                    </div>
                  </dl>
                  <form action={fundDeal} className="mt-4">
                    <input type="hidden" name="fundingId" value={f.id} />
                    <SubmitButton pending="Opening Stripe…">
                      Fund {formatMoney(money.chargedCents, f.currency)}
                    </SubmitButton>
                  </form>
                  <p className="mt-2 text-xs text-neutral-500">
                    The fee comes back with the rest if the deal doesn&apos;t
                    happen.
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {rows.length === 0 && unpaid.length === 0 && (
        <p className="mt-10 text-lg leading-snug text-neutral-500">
          Nothing to review yet. Content turns up here once you&apos;ve picked a
          creator from one of your calls.{" "}
          <Link href="/brand/calls" className="underline underline-offset-4">
            Your calls
          </Link>
        </p>
      )}

      {toReview.length > 0 && (
        <Section title="Waiting on you">
          {toReview.map((r) => (
            <div key={r.latest.id} className={card}>
              <Who
                name={r.latest.deal.creator.name}
                socials={r.latest.deal.creator.socials}
                money={formatMoney(r.terms.amountCents, r.terms.currency)}
              />
              <p className="mt-3 text-base leading-snug">
                <a
                  href={r.latest.url}
                  className="underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Watch v{r.latest.version}
                </a>
                <span className="text-neutral-500">
                  {" "}· sent {r.latest.createdAt.toLocaleDateString()}
                </span>
              </p>
              {r.latest.note && (
                <blockquote className="mt-3 border-l-2 border-neutral-300 pl-4 text-base leading-snug dark:border-neutral-700">
                  {r.latest.note}
                </blockquote>
              )}
              <History items={r.history} />

              <div className="mt-5 flex flex-col gap-4 border-t border-neutral-200 pt-5 dark:border-neutral-800">
                <form action={acceptCut}>
                  <input type="hidden" name="submissionId" value={r.latest.id} />
                  <SubmitButton pending="Approving…">
                    Yes — they can post this
                  </SubmitButton>
                </form>
                <form action={requestChanges}>
                  <input type="hidden" name="submissionId" value={r.latest.id} />
                  <label className={label} htmlFor={`note-${r.latest.id}`}>
                    Or tell them what to change
                  </label>
                  <textarea
                    id={`note-${r.latest.id}`}
                    name="note"
                    rows={3}
                    required
                    placeholder="Be specific — they'll cut against exactly this."
                    className={field}
                  />
                  <div className="mt-3">
                    <SubmitButton variant="secondary" pending="Sending…">
                      Ask for changes
                    </SubmitButton>
                  </div>
                </form>
              </div>
            </div>
          ))}
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title="Approved — waiting for them to post">
          {waiting.map((r) => (
            <div key={r.latest.id} className={card}>
              <Who
                name={r.latest.deal.creator.name}
                socials={r.latest.deal.creator.socials}
                money={formatMoney(r.terms.amountCents, r.terms.currency)}
              />
              <p className="mt-3 text-base leading-snug text-neutral-500">
                You approved{" "}
                <a href={r.latest.url} className="underline underline-offset-4" target="_blank" rel="noreferrer noopener">
                  v{r.latest.version}
                </a>
                . The link to the live post turns up here once it&apos;s up.
              </p>
            </div>
          ))}
        </Section>
      )}

      {asking.length > 0 && (
        <Section title="Changes asked for">
          {asking.map((r) => (
            <div key={r.latest.id} className={card}>
              <Who
                name={r.latest.deal.creator.name}
                socials={r.latest.deal.creator.socials}
                money={formatMoney(r.terms.amountCents, r.terms.currency)}
              />
              {r.latest.reviewNote && (
                <blockquote className="mt-3 border-l-2 border-neutral-300 pl-4 text-base leading-snug dark:border-neutral-700">
                  {r.latest.reviewNote}
                </blockquote>
              )}
              <p className="mt-3 text-base leading-snug text-neutral-500">
                Waiting on their next cut.
              </p>
            </div>
          ))}
        </Section>
      )}

      {live.length > 0 && (
        <Section title="Live">
          {live.map((r) => (
            <div key={r.latest.id} className={card}>
              <Who
                name={r.latest.deal.creator.name}
                socials={r.latest.deal.creator.socials}
                money={formatMoney(r.terms.amountCents, r.terms.currency)}
              />
              <p className="mt-3 text-base leading-snug">
                <a
                  href={r.latest.postedUrl!}
                  className="underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  See the post
                </a>
                <span className="text-neutral-500">
                  {" "}· posted {r.latest.postedAt?.toLocaleDateString() ?? ""}
                </span>
              </p>
              <Verdict submission={r.latest} />
            </div>
          ))}
        </Section>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="text-sm font-medium uppercase tracking-[0.16em] text-neutral-400">
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-6">{children}</div>
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 rounded-xl border border-neutral-200 px-5 py-4 text-base leading-snug text-neutral-500 dark:border-neutral-800">
      {children}
    </p>
  );
}

function Who({
  name,
  socials,
  money,
}: {
  name: string;
  socials: ProvableAccount[];
  money: string;
}) {
  const account = provenFirst(socials)[0];
  return (
    <p className="font-display text-xl font-medium leading-tight">
      {name}
      <span className="text-neutral-500">
        {account ? ` · @${account.handle.replace(/^@/, "")}` : ""}
        {/* Accepting a cut is what releases the money, so this is the last
            surface before payment — and the last place worth saying that
            nobody has confirmed the account. */}
        {account && !accountIsProven(account) ? " (unconfirmed)" : ""}
        {money ? ` · ${money}` : ""}
      </span>
    </p>
  );
}

/** Earlier cuts on this deal, so a brand can see what it already asked for
 *  rather than repeating a note the creator has already acted on. */
function History({
  items,
}: {
  items: { id: string; version: number; url: string; reviewNote: string | null }[];
}) {
  if (items.length === 0) return null;
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-base text-neutral-500 underline underline-offset-4">
        Earlier cuts ({items.length})
      </summary>
      <ul className="mt-3 flex flex-col gap-3">
        {items.map((s) => (
          <li key={s.id} className="text-base leading-snug text-neutral-500">
            v{s.version} ·{" "}
            <a href={s.url} className="underline underline-offset-4" target="_blank" rel="noreferrer noopener">
              the cut
            </a>
            {s.reviewNote ? ` · you said: “${s.reviewNote}”` : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * What the platform said, for the brand.
 *
 * This is the answer to "did they actually post it, and does it say what we
 * asked" — the question a brand would otherwise have to go and check by hand.
 * It carries the time it was taken, because a confirmation is about a moment:
 * a post can come down after it was confirmed.
 */
function Verdict({
  submission,
}: {
  submission: { verification: unknown; verifiedAt: Date | null };
}) {
  const verdict = readVerification(submission.verification);
  return (
    <div className="mt-3">
      <p className="text-base leading-snug">
        {verdictLine(verdict)}
        {submission.verifiedAt && (
          <span className="text-neutral-500">
            {" "}· checked {submission.verifiedAt.toLocaleDateString()}
          </span>
        )}
      </p>
      {verdict && verdict.notes.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-base leading-snug text-neutral-500">
          {verdict.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {verdict?.stats && (
        <p className="mt-2 text-base text-neutral-500">
          {verdict.stats.views.toLocaleString()} views ·{" "}
          {verdict.stats.likes.toLocaleString()} likes ·{" "}
          {verdict.stats.comments.toLocaleString()} comments, as of that check.
        </p>
      )}
    </div>
  );
}
