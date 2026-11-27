import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { SubmitButton } from "@/components/SubmitButton";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { formatMoney, parseTerms, termsApprovalIsCurrent } from "@/lib/deals/terms";
import { clearToWork, openFunding, payoutLine } from "@/lib/money/funding";
import { checkPostedUrl, type PlatformName } from "@/lib/content/posted";
import { readVerification, verdictLine } from "@/lib/content/verify";
import { recheckPost, recordPosted, submitCut } from "./actions";

export const dynamic = "force-dynamic";
/** recordPosted() and recheckPost() call TikTok from a server action, which
 *  can be three paged requests plus a token refresh. The platform default
 *  would cut that off mid-check. */
export const maxDuration = 60;

/**
 * The work, and what the brand said about it.
 *
 * Ordered by what costs the creator most to miss, the same rule irisGreeting()
 * follows: a yes they have not posted yet is money sitting still, changes
 * asked for are a deadline moving, and a cut nobody has opened needs nothing
 * from them at all. A deal whose terms are not approved is deliberately NOT
 * here — that decision lives on /creator, and showing it twice would make
 * this page a second inbox.
 */

type Submission = {
  id: string;
  version: number;
  url: string;
  note: string | null;
  status: string;
  reviewNote: string | null;
  reviewedAt: Date | null;
  postedUrl: string | null;
  postedAt: Date | null;
  verification: unknown;
  verifiedAt: Date | null;
  createdAt: Date;
};

const card =
  "rounded-xl border border-neutral-200 px-5 py-5 dark:border-neutral-800";
const field =
  "mt-2 w-full rounded-lg border border-neutral-300 bg-transparent px-4 py-3 text-base dark:border-neutral-700";
const label = "text-sm font-medium uppercase tracking-[0.16em] text-neutral-400";
const heading = "text-sm font-medium uppercase tracking-[0.16em] text-neutral-400";

export default async function CreatorWorkPage(props: PageProps<"/creator/work">) {
  const creator = await requireCreator();
  const { error, sent, posted, rechecked } = await props.searchParams;

  const [deals, socials] = await Promise.all([
    prisma.deal.findMany({
      where: {
        creatorId: creator.id,
        state: { notIn: ["LOST", "PAID", "RENEWAL_WATCH"] },
      },
      include: {
        brand: { select: { name: true } },
        submissions: { orderBy: { version: "desc" } },
        fundings: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.socialAccount.findMany({
      where: { creatorId: creator.id },
      select: { platform: true, handle: true },
    }),
  ]);

  const rows = deals.map((d) => {
    const latest = (d.submissions[0] ?? null) as Submission | null;
    return {
      deal: d,
      terms: parseTerms(d.terms),
      approved: termsApprovalIsCurrent(d),
      // The money, as the creator needs to see it: is it there, and if not,
      // has the brand even been asked. A creator told only "you can't work on
      // this yet" learns nothing; one told "they've been asked and haven't
      // paid" knows exactly who to wait on.
      funding: openFunding(d.fundings),
      funded: clearToWork(openFunding(d.fundings)),
      latest,
      history: d.submissions.slice(1) as Submission[],
    };
  });

  // The five states this page can be in, most costly to miss first.
  const toPost = rows.filter(
    (r) => r.latest?.status === "ACCEPTED" && !r.latest.postedUrl,
  );
  const toFix = rows.filter((r) => r.latest?.status === "CHANGES_REQUESTED");
  // Approved AND funded. The money being at Stripe is what makes a deal work
  // to do rather than a promise, so an unfunded deal is not in the make pile.
  const toMake = rows.filter((r) => r.approved && r.funded && !r.latest);
  // Approved, agreed, and nobody has paid. Its own section rather than a
  // silence, because this is the state where a creator would otherwise sit
  // wondering whether the product is broken.
  const awaitingMoney = rows.filter((r) => r.approved && !r.funded && !r.latest);
  const waiting = rows.filter((r) => r.latest?.status === "PENDING");
  const done = rows.filter(
    (r) => r.latest?.status === "ACCEPTED" && r.latest.postedUrl,
  );
  // Deals that cannot be worked on yet, counted but not listed.
  const blocked = rows.filter((r) => !r.approved && !r.latest).length;

  const nothing =
    toPost.length +
      toFix.length +
      toMake.length +
      awaitingMoney.length +
      waiting.length +
      done.length ===
    0;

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
        Your work
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        Send a cut to the brand before you post it. They either say yes or tell
        you what to change, and nothing goes public until you&apos;ve got a yes.
      </p>

      {error === "link" && <Notice>That wasn&apos;t a link I can open. Paste the whole address, starting with https://.</Notice>}
      {error === "terms" && (
        <Notice>
          The money on that deal isn&apos;t agreed yet — or it changed after you
          approved it. <Link href="/creator" className="underline underline-offset-4">Have a look at the terms</Link> first, then send your cut.
        </Notice>
      )}
      {error === "accepted" && <Notice>They already said yes to that one. What&apos;s left is posting it.</Notice>}
      {error === "unfunded" && (
        <Notice>
          The money for that one isn&apos;t in yet, so don&apos;t make anything
          for it. I ask the brand to pay before you start — that way you&apos;re
          never making something on a promise. I&apos;ll move it into your list
          the moment it lands.
        </Notice>
      )}
      {error === "posted" && (
        <Notice>
          I couldn&apos;t place that link. Paste the address of the live post
          itself, from the platform you agreed to.
        </Notice>
      )}
      {sent && <Notice>Sent. They&apos;ll see it next time they look.</Notice>}
      {posted && <Notice>Got it — that&apos;s logged as live.</Notice>}
      {rechecked && <Notice>Looked again just now.</Notice>}

      {nothing && (
        <p className="mt-10 text-lg leading-snug text-neutral-500">
          {blocked > 0
            ? "Nothing to make yet. Approve the terms on your deals and the work will show up here."
            : "Nothing to make yet. Raise your hand on a call and this is where the work will be."}{" "}
          <Link href={blocked > 0 ? "/creator" : "/creator/calls"} className="underline underline-offset-4">
            {blocked > 0 ? "Your deals" : "Open calls"}
          </Link>
        </p>
      )}

      {toPost.length > 0 && (
        <Section title="Say yes — now post it">
          {toPost.map((r) => (
            <div key={r.deal.id} className={card}>
              <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
              <p className="mt-3 text-base leading-snug">
                {r.deal.brand.name} approved{" "}
                <a href={r.latest!.url} className="underline underline-offset-4" target="_blank" rel="noreferrer noopener">
                  your cut
                </a>
                . Post it, then paste the link so the invoice can go out.
              </p>
              <form action={recordPosted} className="mt-4">
                <input type="hidden" name="submissionId" value={r.latest!.id} />
                <label className={label} htmlFor={`posted-${r.latest!.id}`}>
                  Where it went live
                </label>
                <input
                  id={`posted-${r.latest!.id}`}
                  name="postedUrl"
                  type="url"
                  required
                  placeholder="https://www.tiktok.com/@you/video/…"
                  className={field}
                />
                <div className="mt-3">
                  <SubmitButton pending="Logging it…">It&apos;s live</SubmitButton>
                </div>
              </form>
            </div>
          ))}
        </Section>
      )}

      {toFix.length > 0 && (
        <Section title="They asked for changes">
          {toFix.map((r) => (
            <div key={r.deal.id} className={card}>
              <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
              {r.latest!.reviewNote && (
                <blockquote className="mt-3 border-l-2 border-neutral-300 pl-4 text-base leading-snug dark:border-neutral-700">
                  {r.latest!.reviewNote}
                </blockquote>
              )}
              <p className="mt-3 text-base leading-snug text-neutral-500">
                That was on v{r.latest!.version}. Send the next cut when it&apos;s ready.
              </p>
              <CutForm dealId={r.deal.id} next={r.latest!.version + 1} owed={r.terms.deliverables} />
              <History items={[r.latest!, ...r.history]} />
            </div>
          ))}
        </Section>
      )}

      {toMake.length > 0 && (
        <Section title="Make it and send it">
          {toMake.map((r) => (
            <div key={r.deal.id} className={card}>
              <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
              {/* Said on the card that asks for the work, not buried on an
                  account page. The reason a creator can start is that the
                  money is already sitting there, and that is worth reading at
                  the moment they decide to pick up a camera. */}
              <p className="mt-2 text-base leading-snug text-neutral-500">
                Paid for already — it&apos;s held at Stripe, not with the brand.{" "}
                {payoutLine(
                  r.terms.amountCents ?? 0,
                  r.funding?.creatorFeeBps ?? 0,
                  r.terms.currency,
                )}{" "}
                It comes to you once the post is up and I&apos;ve checked it.
              </p>
              <CutForm dealId={r.deal.id} next={1} owed={r.terms.deliverables} />
            </div>
          ))}
        </Section>
      )}

      {awaitingMoney.length > 0 && (
        <Section title="Waiting on the brand to pay">
          {awaitingMoney.map((r) => (
            <div key={r.deal.id} className={card}>
              <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
              <p className="mt-2 text-base leading-snug text-neutral-500">
                {r.funding
                  ? `${r.deal.brand.name} has been asked to put the money up before you start. Don't make anything yet — I'll move this into your list the moment it lands.`
                  : `You've approved the terms. I'm getting the money committed before you make anything, so this isn't yours to start yet.`}
              </p>
            </div>
          ))}
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title="With the brand">
          {waiting.map((r) => (
            <div key={r.deal.id} className={card}>
              <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
              <p className="mt-3 text-base leading-snug text-neutral-500">
                v{r.latest!.version} is with {r.deal.brand.name}. You can still
                swap the link until they open it.
              </p>
              <CutForm dealId={r.deal.id} next={r.latest!.version} owed={r.terms.deliverables} current={r.latest!} />
              <History items={r.history} />
            </div>
          ))}
        </Section>
      )}

      {done.length > 0 && (
        <Section title="Posted">
          {done.map((r) => {
            const verdict = readVerification(r.latest!.verification);
            // The URL check is only worth showing when the platform could not
            // be asked. Once TikTok has confirmed the post, reading the link
            // back to the creator is noise.
            const check = verdict?.outcome === "verified"
              ? null
              : checkPostedUrl(
                  r.latest!.postedUrl!,
                  socials as { platform: PlatformName; handle: string }[],
                );
            return (
              <div key={r.deal.id} className={card}>
                <Line brand={r.deal.brand.name} money={formatMoney(r.terms.amountCents, r.terms.currency)} format={r.terms.format} />
                <p className="mt-3 text-base leading-snug">
                  <a href={r.latest!.postedUrl!} className="underline underline-offset-4" target="_blank" rel="noreferrer noopener">
                    Live
                  </a>
                  <span className="text-neutral-500">
                    {" "}· logged {r.latest!.postedAt?.toLocaleDateString() ?? ""}
                  </span>
                </p>

                <p className="mt-3 text-base leading-snug">
                  {verdictLine(verdict)}
                  {r.latest!.verifiedAt && (
                    <span className="text-neutral-500">
                      {" "}· checked {r.latest!.verifiedAt.toLocaleDateString()}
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
                    {verdict.stats.likes.toLocaleString()} likes, as of that check.
                  </p>
                )}
                {check && check.problems.length > 0 && (
                  <ul className="mt-2 flex flex-col gap-1 text-base leading-snug text-neutral-500">
                    {check.problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
                <form action={recheckPost} className="mt-4">
                  <input type="hidden" name="submissionId" value={r.latest!.id} />
                  <SubmitButton variant="secondary" pending="Looking…">
                    Check it again
                  </SubmitButton>
                </form>
              </div>
            );
          })}
        </Section>
      )}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className={heading}>{title}</h2>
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

function Line({
  brand,
  money,
  format,
}: {
  brand: string;
  money: string;
  format: string;
}) {
  return (
    <p className="font-display text-xl font-medium leading-tight">
      {brand}
      <span className="text-neutral-500">
        {format ? ` · ${format}` : ""}
        {money ? ` · ${money}` : ""}
      </span>
    </p>
  );
}

/** The one form on this page. `current` is set only while a cut is still
 *  editable, so the field comes up holding what was sent rather than empty. */
function CutForm({
  dealId,
  next,
  owed,
  current,
}: {
  dealId: string;
  next: number;
  owed: string;
  current?: Submission;
}) {
  return (
    <form action={submitCut} className="mt-4">
      <input type="hidden" name="dealId" value={dealId} />
      {owed && (
        <p className="mb-4 text-base leading-snug text-neutral-500">
          What they asked for: {owed}
        </p>
      )}
      <label className={label} htmlFor={`url-${dealId}`}>
        Link to v{next}
      </label>
      <input
        id={`url-${dealId}`}
        name="url"
        type="url"
        required
        defaultValue={current?.url}
        placeholder="An unlisted upload, a Drive link, anything they can open"
        className={field}
      />
      <label className={`${label} mt-4 block`} htmlFor={`note-${dealId}`}>
        Anything to say about it
      </label>
      <textarea
        id={`note-${dealId}`}
        name="note"
        rows={3}
        defaultValue={current?.note ?? ""}
        placeholder="Optional."
        className={field}
      />
      <div className="mt-3">
        <SubmitButton pending="Sending…">
          {current ? "Swap the link" : "Send it to them"}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Every earlier cut and what was said about it. Append-only, so this is the
 *  record of what changed and why rather than a list of edits. */
function History({ items }: { items: Submission[] }) {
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
            {s.status === "CHANGES_REQUESTED" && s.reviewNote
              ? ` · they said: “${s.reviewNote}”`
              : s.status === "ACCEPTED"
                ? " · accepted"
                : ""}
          </li>
        ))}
      </ul>
    </details>
  );
}
