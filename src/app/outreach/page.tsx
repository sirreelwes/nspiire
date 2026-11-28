import Link from "next/link";
import { ConsoleNav } from "@/components/ConsoleNav";
import { PageLead } from "@/components/PageLead";
import { requireOperator } from "@/lib/auth/operator";
import { arch } from "@/components/Button";
import { SOURCE, SUBJECT, TIERS, compose, targetsFor, type Owner } from "@/lib/outreach/targets";
import { inOrder, outreachLead, words } from "@/lib/outreach/lead";
import { Letter } from "./letter";

export const dynamic = "force-dynamic";

/**
 * Brand outreach — the demand side, written by hand.
 *
 * What was here first was a report: three paragraphs explaining how the list
 * was scored, then twenty-one rows grouped into three tiers, each row showing
 * an address field, an open textarea and four buttons. Everything was true and
 * none of it could be read. It was the mistake the creator surface already
 * names — "three is a choice; twelve is a spreadsheet" — made on a page whose
 * whole job is to get one good email written.
 *
 * So: the next brand is named in full type at the top, three cards are shown,
 * and the rest wait behind "show me three more". The letter is behind a
 * disclosure, because a list of twenty-one open forms is not a list. The
 * methodology moved to the bottom, where something that explains the page
 * belongs — a page that opens by explaining itself has nothing to say.
 *
 * Two things this page deliberately is not.
 *
 * It is not a sender. Nothing in this codebase can send email and that is
 * still right — these go from a real mailbox, so replies land in an inbox a
 * person reads and the first impression of Nspiire is a person.
 *
 * It is not a record. The list is a typed module in the repo and the "sent"
 * tick is in one browser. Shared state needs a model and a migration, and a
 * migration has to be applied before main deploys: a decision to take
 * deliberately, not a side effect of wanting a checkbox.
 *
 * On identity: the operator gate is one shared password and the cookie carries
 * no identity at all, so this page cannot tell Gabi from Wes. The switch says
 * "showing" rather than "signed in as" for that reason.
 *
 * `console` on the <main> is not decoration: --orange, --line and the ink
 * greys are scoped to that class, and every control this page borrows from
 * console-ui reads them. Without it the accent resolves to nothing and the
 * fields lose their borders. It also pins the surface light, which is the
 * deliberate choice globals.css explains — the same page at midnight as at
 * noon.
 */

const BATCH = 3;

/**
 * What an address is worth, by the inbox it is.
 *
 * Fifteen of the twenty-one publish one, but only four publish the one that
 * exists for this conversation. Saying which is which on the card is the
 * difference between an email that lands on a desk and one that queues behind
 * order enquiries.
 */
const DOOR: Record<"partnerships" | "press" | "general", string> = {
  partnerships: "the inbox that exists for exactly this",
  press: "press, so usually read by someone who can pass it on",
  general: "customer service, so say who it is for in the first line",
};

export default async function OutreachPage(props: PageProps<"/outreach">) {
  await requireOperator("/outreach");

  const { who, show } = await props.searchParams;
  const view: Owner | "all" = who === "Wes" || who === "Gabi" ? who : "all";
  const ordered = inOrder(targetsFor(view));
  const { lead, follow } = outreachLead(ordered);

  // ?show=6 widens the batch. Clamped, so a hand-edited URL cannot do anything
  // the button could not.
  const requested = Number(typeof show === "string" ? show : BATCH);
  const limit = Math.min(
    ordered.length,
    Math.max(
      BATCH,
      Number.isFinite(requested) ? Math.ceil(requested / BATCH) * BATCH : BATCH,
    ),
  );
  const shown = ordered.slice(0, limit);
  const remaining = ordered.length - shown.length;
  const widen = (n: number) =>
    view === "all" ? `/outreach?show=${n}` : `/outreach?who=${view}&show=${n}`;

  return (
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-10 text-center sm:py-16">
      <ConsoleNav current="/outreach" />

      <PageLead>
        <p>
          {lead} <span className="text-[var(--ink-soft)]">{follow}</span>
        </p>
        <p className="mt-3 text-base text-[var(--ink-soft)]">
          Don&apos;t pitch the roster — two creators is not one. Ask who
          they&apos;re looking for; the answer is also a brief for who to go
          and sign.
        </p>
      </PageLead>

      <div className="mt-8 flex flex-wrap items-baseline justify-center gap-x-4 gap-y-2 text-base">
        <span className="text-[var(--ink-faint)]">Showing</span>
        {(["all", "Wes", "Gabi"] as const).map((o) => {
          const href = o === "all" ? "/outreach" : `/outreach?who=${o}`;
          const mine = view === o;
          return (
            <Link
              key={o}
              href={href}
              aria-current={mine ? "page" : undefined}
              className={
                mine
                  ? "font-medium text-[var(--orange)]"
                  : "text-[var(--ink-soft)] underline underline-offset-4"
              }
            >
              {o === "all" ? "everyone" : `${o}'s`}
            </Link>
          );
        })}
      </div>

      <ul className="mt-6 flex flex-col gap-5">
        {shown.map((t) => (
          <li
            key={t.slug}
            className="rounded-xl border border-[var(--line)] px-5 py-5"
          >
            <p className="text-sm uppercase tracking-[0.14em] text-[var(--ink-faint)]">
              {TIERS[t.tier]}
            </p>
            <h2 className="mt-1 text-xl font-medium">
                {t.site ? (
                  <a
                    href={t.site}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    {t.name}
                  </a>
              ) : (
                t.name
              )}
            </h2>

            {t.note && (
              <p className="mt-2 text-base leading-snug text-[var(--ink)]">
                {t.note}
              </p>
            )}

            <p className="mt-3 text-base text-[var(--ink-soft)]">
              {t.paidTierPct !== undefined ? (
                <>
                  <span className="font-medium text-[var(--orange)]">
                    {t.paidTierPct}% paid-tier
                  </span>
                  {t.postsPerYear ? ` · ${t.postsPerYear} posts a year` : ""}
                </>
              ) : (
                "No tracked programme — the timing is the argument, not the numbers"
              )}
            </p>

            <p className="mt-2 text-base leading-snug text-[var(--ink-soft)]">
              {t.contact ? (
                <>
                  <span className="text-[var(--ink)]">
                    {t.contact.address}
                  </span>{" "}
                  — {DOOR[t.contact.kind]}.{" "}
                  <a
                    href={t.contact.source}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    Where it came from
                  </a>
                </>
              ) : (
                <>
                  {t.routeIn}
                  {t.routeUrl && (
                    <>
                      {" "}
                      <a
                        href={t.routeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-4"
                      >
                        Open
                      </a>
                    </>
                  )}
                </>
              )}
            </p>

            <Letter
              slug={t.slug}
              subject={SUBJECT}
              to={t.contact?.address}
              draft={compose(t, view === "all" ? t.owner : view)}
            />
          </li>
        ))}
      </ul>

      {remaining > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <Link href={widen(limit + BATCH)} className={arch("secondary", "md")}>
            Show me {words(Math.min(BATCH, remaining))} more
          </Link>
          <span className="text-base text-[var(--ink-soft)]">
            {words(remaining)} more when you want {remaining === 1 ? "it" : "them"}.
          </span>
        </div>
      )}

      <details className="mt-14 text-left">
        <summary className="cursor-pointer text-base text-[var(--ink-soft)] underline underline-offset-4">
          How this list was built, and what not to promise
        </summary>

        <p className="mt-4 text-base leading-snug text-[var(--ink)]">
          The figure on each card is the share of a brand&apos;s creator
          partnerships where the creator averages 10,000+ views a post. Nobody
          gets a 100,000-view creator with a free dress, so that number is the
          difference between a budget and a gifting list. Peppermayo sits at
          29.3% for comparison. Tier 1 leads because those are meetings and
          their timing decays; everything after is ordered by that share.
        </p>

        <ul className="mt-4 flex list-disc flex-col gap-2 pl-5 text-base leading-snug text-[var(--ink-soft)]">
          <li>
            Peppermayo&apos;s open $12,000 call is the strongest line available
            and it is their name. Ask them before using it. Until then: &ldquo;a
            social-first fashion brand with an open five-figure call&rdquo;.
          </li>
          <li>
            Don&apos;t promise a payment date. The gateway is scaffolding and
            the payment-agent structure has not been through a lawyer.
          </li>
          <li>
            A brand choosing a creator on a call sets the application status and
            stops there — the hand-off into terms is manual, so watch for it.
          </li>
          <li>
            Every figure is re-readable at its source ({SOURCE}). Don&apos;t
            round one and don&apos;t move one brand&apos;s number onto another.
          </li>
        </ul>
      </details>
      </div>
    </main>
  );
}
