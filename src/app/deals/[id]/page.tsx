import Link from "next/link";
import { ConsoleNav } from "@/components/ConsoleNav";
import { requireOperator } from "@/lib/auth/operator";
import { notFound } from "next/navigation";
import { prisma, hasDatabase } from "@/lib/prisma";
import { DEAL_FLOW, type DealState } from "@/lib/deals/stateMachine";
import { STATE_LABELS, actorLabel } from "@/lib/deals/labels";
import {
  formatDays,
  formatMoney,
  parseTerms,
  termsApprovalIsCurrent,
} from "@/lib/deals/terms";
import {
  checkDealGuardrails,
  parseGuardrails,
  type GuardrailViolation,
} from "@/lib/deals/guardrails";
import { transitionDeal, updateDealTerms } from "@/app/deals/actions";
import {
  openDealFunding,
  recordOffPlatformFunding,
  releaseFunding,
  releaseKillFee,
  returnFunding,
  voidFunding,
} from "@/app/deals/money";
import {
  KILL_FEE_BPS,
  REVIEW_DAYS,
  describeFee,
  fundingLine,
  killFeeEarned,
  killSplit,
  openFunding,
  payoutLine,
  releaseVerdict,
  roundsLeft,
  brandChargeLine,
  dealSplit,
  type FundingStatus,
  type ReleaseVerdict,
} from "@/lib/money/funding";
import { stripeConfigured, stripeTestMode } from "@/lib/money/stripe";
import { readVerification } from "@/lib/content/verify";
import { creatorIdentity } from "@/lib/tiktok/identity";
import { SubmitButton } from "@/components/SubmitButton";
import {
  Crumb,
  ErrorBanner,
  NotConnected,
  Section,
  StateBadge,
  TermsFields,
  centsToInput,
  field,
  ghostBtn,
  hint,
  label,
  primaryBtn,
} from "@/app/deals/ui";

export const dynamic = "force-dynamic";

async function load(id: string) {
  if (!hasDatabase) return { ready: false as const };
  try {
    const deal = await prisma.deal.findUnique({
      where: { id },
      include: {
        brand: true,
        // `include: { creator: true }` brings the columns but not the
        // relation, and the identity question is answered by the socials.
        creator: { include: { socials: true } },
        fundings: { orderBy: { createdAt: "desc" } },
        submissions: { orderBy: { version: "asc" } },
        transitions: { orderBy: { createdAt: "desc" }, take: 100 },
      },
    });
    return { ready: true as const, deal };
  } catch {
    return { ready: false as const, unreachable: true };
  }
}

export default async function DealPage(props: PageProps<"/deals/[id]">) {
  await requireOperator();

  const { id } = await props.params;
  const { error } = await props.searchParams;
  const data = await load(id);

  if (!data.ready) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:py-16">
        <ConsoleNav current="/deals" />
      <Crumb href="/deals">← Deals</Crumb>
        <NotConnected unreachable={"unreachable" in data && data.unreachable} />
      </main>
    );
  }
  if (!data.deal) notFound();

  const deal = data.deal;
  const state = deal.state as DealState;
  const terms = parseTerms(deal.terms);
  const guardrails = parseGuardrails(deal.creator.guardrails);
  const violations = checkDealGuardrails({
    terms,
    guardrails: deal.creator.guardrails,
    brandName: deal.brand.name,
    brandCategory: deal.brand.category,
  });
  const next = DEAL_FLOW[state];

  // The money. `live` is the funding that is still in play; the rest are
  // history and are listed under it so a returned-then-refunded deal reads as
  // a sequence rather than a contradiction.
  const live = openFunding(deal.fundings);
  const accepted = deal.submissions.filter((s) => s.status === "ACCEPTED");
  const postedCut = accepted.find((s) => s.postedUrl) ?? accepted[0] ?? null;
  const who = creatorIdentity(deal.creator);
  const verdict = releaseVerdict({
    accepted: accepted.length > 0,
    postedUrl: postedCut?.postedUrl ?? null,
    verification: readVerification(postedCut?.verification),
    identity: who,
  });
  const killEarned = killFeeEarned(deal.submissions);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 sm:py-16">
      <ConsoleNav current="/deals" />
      <Crumb href="/deals">← Deals</Crumb>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {deal.brand.name}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            {deal.creator.name}
            {deal.creator.niche ? ` · ${deal.creator.niche}` : ""}
            {deal.brand.category ? ` · ${deal.brand.category}` : ""}
          </p>
        </div>
        <StateBadge state={state} />
      </div>

      <ErrorBanner message={typeof error === "string" ? error : undefined} />

      {violations.length > 0 && <GuardrailAlert violations={violations} />}

      <div className="mt-10 flex flex-col gap-12">
        {/* The creator's terms gate, shown before the operator clicks a button
            that will be refused. Derived from the fingerprint, so "approved"
            here means approved for the terms CURRENTLY on the deal. */}
        <Section title="Creator approval">
          {termsApprovalIsCurrent(deal) ? (
            <p className="text-base">
              <span className="font-medium text-[var(--logo-accent)]">
                {deal.creator.name} approved these terms
              </span>
              {deal.termsApprovedAt && (
                <span className="text-neutral-500">
                  {" on "}
                  {deal.termsApprovedAt.toISOString().slice(0, 10)}
                </span>
              )}
              . A contract can go out.
            </p>
          ) : deal.termsApprovedAt ? (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-base text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              The terms changed after {deal.creator.name} approved them. They
              need to approve again before a contract can be sent.
            </p>
          ) : (
            <p className="text-base text-neutral-600 dark:text-neutral-300">
              Waiting on {deal.creator.name}. They approve terms from their own
              sign-in, and no contract can be sent until they do.
            </p>
          )}
          {deal.creatorTermsNote && (
            <p className="mt-3 text-base text-neutral-500">
              They asked for changes: “{deal.creatorTermsNote}”
            </p>
          )}
        </Section>

        {/* The money, between the creator's approval and the pipeline
            buttons, because that is the order it happens in: they agree, the
            brand pays, the work gets made, the money is released. */}
        <Section title="Money">
          <DealMoney
            dealId={deal.id}
            live={live}
            history={deal.fundings.filter((f) => f.id !== live?.id)}
            terms={terms}
            creatorName={deal.creator.name}
            payoutsReady={Boolean(deal.creator.stripeAccountId && deal.creator.payoutsEnabled)}
            identity={who}
            creatorId={deal.creator.id}
            termsCurrent={termsApprovalIsCurrent(deal)}
            verdict={verdict}
            killEarned={killEarned}
            roundsLeft={roundsLeft(deal.submissions)}
          />
        </Section>

        <Section title="Move this deal">
          <MoveDeal dealId={deal.id} state={state} next={next} />
        </Section>

        <Section title="Terms">
          <form action={updateDealTerms} className="flex flex-col gap-4">
            <input type="hidden" name="dealId" value={deal.id} />
            <TermsFields
              formats={guardrails.offeredFormats}
              defaults={{
                format: terms.format,
                amount: centsToInput(terms.amountCents),
                usageDays: terms.usageDays?.toString() ?? "",
                exclusivityDays: terms.exclusivityDays?.toString() ?? "",
                deliverables: terms.deliverables,
                notes: terms.notes,
              }}
            />
            <button type="submit" className={`${primaryBtn} self-start`}>
              Save terms
            </button>
            <p className={hint}>
              Saving terms isn&apos;t a state change, so it isn&apos;t logged as
              one. The next move snapshots whatever the terms say at that moment.
            </p>
          </form>
        </Section>

        <Section title={`${deal.creator.name}'s guardrails`}>
          <GuardrailPanel guardrails={guardrails} format={terms.format} />
        </Section>

        <Section title="History">
          <Timeline
            transitions={deal.transitions}
            createdAt={deal.createdAt}
            creatorName={deal.creator.name}
            brandName={deal.brand.name}
          />
        </Section>
      </div>
    </main>
  );
}

function GuardrailAlert({ violations }: { violations: GuardrailViolation[] }) {
  return (
    <div
      role="alert"
      className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-900 dark:bg-amber-950"
    >
      <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
        Outside guardrails
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900 dark:text-amber-200">
        {violations.map((v, i) => (
          <li key={`${v.field}-${i}`}>{v.message}</li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
        You can still move this deal — you&apos;re the human. The Negotiator
        can&apos;t: terms outside guardrails always stop and ask.
      </p>
    </div>
  );
}

/**
 * One button per legal next state, read straight off DEAL_FLOW, plus a note
 * that goes into the log. Nothing else can move a deal.
 */
function MoveDeal({
  dealId,
  state,
  next,
}: {
  dealId: string;
  state: DealState;
  next: DealState[];
}) {
  if (next.length === 0) {
    return (
      <p className="text-sm text-neutral-500">
        {STATE_LABELS[state]} is the end of the line. Nothing moves from here.
      </p>
    );
  }
  return (
    <form action={transitionDeal} className="flex flex-col gap-4">
      <input type="hidden" name="dealId" value={dealId} />
      <div>
        <label className={label} htmlFor="note">
          Note for the log
        </label>
        <textarea
          id="note"
          name="note"
          rows={2}
          className={field}
          placeholder="Why it moved — this is what the terms advisor learns from"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {next.map((to) => (
          <button
            key={to}
            type="submit"
            name="to"
            value={to}
            className={to === "LOST" ? ghostBtn : primaryBtn}
          >
            {to === "LOST" ? "Mark lost" : `→ ${STATE_LABELS[to]}`}
          </button>
        ))}
      </div>
    </form>
  );
}

function GuardrailPanel({
  guardrails,
  format,
}: {
  guardrails: ReturnType<typeof parseGuardrails>;
  format: string;
}) {
  const floorEntry = Object.entries(guardrails.floorRatesCents).find(
    ([k]) => k.trim().toLowerCase() === format.trim().toLowerCase(),
  );
  return (
    <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
      <Stat
        term={floorEntry ? `Floor · ${floorEntry[0]}` : "Floor"}
        value={floorEntry ? formatMoney(floorEntry[1]) : "No matching format"}
      />
      <Stat term="Max usage" value={formatDays(guardrails.maxUsageDays)} />
      <Stat
        term="Max exclusivity"
        value={formatDays(guardrails.maxExclusivityDays)}
      />
      <Stat
        term="Won't work with"
        value={
          guardrails.doNotWorkWith.length
            ? guardrails.doNotWorkWith.join(", ")
            : "—"
        }
      />
    </dl>
  );
}

function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-neutral-400">
        {term}
      </dt>
      <dd className="mt-1 break-words text-neutral-700 dark:text-neutral-300">
        {value}
      </dd>
    </div>
  );
}

type TransitionRow = {
  id: string;
  fromState: string;
  toState: string;
  actor: string;
  note: string | null;
  termsSnapshot: unknown;
  createdAt: Date;
};

function Timeline({
  transitions,
  createdAt,
  creatorName,
  brandName,
}: {
  transitions: TransitionRow[];
  createdAt: Date;
  creatorName: string;
  brandName: string;
}) {
  return (
    <ol className="flex flex-col gap-4">
      {transitions.map((t) => {
        const snapshot = parseTerms(t.termsSnapshot);
        return (
          <li
            key={t.id}
            className="rounded-xl border border-neutral-200 px-4 py-3 dark:border-neutral-800"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-medium">
                {STATE_LABELS[t.fromState as DealState]} →{" "}
                {STATE_LABELS[t.toState as DealState]}
              </span>
              <When at={t.createdAt} />
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              {actorLabel(t.actor)}
              {" · terms at the time: "}
              {snapshot.format || "no format"} ·{" "}
              {formatMoney(snapshot.amountCents, snapshot.currency)} · usage{" "}
              {formatDays(snapshot.usageDays).toLowerCase()} · exclusivity{" "}
              {formatDays(snapshot.exclusivityDays).toLowerCase()}
            </p>
            {t.note && (
              <p className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
                {t.note}
              </p>
            )}
          </li>
        );
      })}
      <li className="rounded-xl border border-dashed border-neutral-200 px-4 py-3 dark:border-neutral-800">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-medium">Deal created — Pitched</span>
          <When at={createdAt} />
        </div>
        <p className="mt-1 text-xs text-neutral-500">
          {creatorName} → {brandName}. Creating a deal isn&apos;t a state change,
          so there&apos;s no log row for it.
        </p>
      </li>
    </ol>
  );
}

/** Rendered on the server only, so pin it to UTC and say so. */
function When({ at }: { at: Date }) {
  const iso = at.toISOString();
  const shown = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(at);
  return (
    <time dateTime={iso} className="text-xs tabular-nums text-neutral-400">
      {shown} UTC
    </time>
  );
}

/**
 * The money on one deal, and the four things an operator can do to it.
 *
 * Written to be read before it is clicked. Every button says what will move
 * and to whom, the numbers are broken out rather than totalled, and anything
 * that cannot be done right now is shown as a sentence explaining why rather
 * than a disabled control with no explanation. This is the screen where a
 * person decides to send somebody else's money, and a UI that is merely
 * efficient here is a UI that produces mistakes.
 */
function DealMoney({
  dealId,
  live,
  history,
  terms,
  creatorName,
  payoutsReady,
  identity,
  creatorId,
  termsCurrent,
  verdict,
  killEarned,
  roundsLeft: left,
}: {
  dealId: string;
  live: {
    id: string;
    status: FundingStatus;
    amountCents: number;
    currency: string;
    creatorFeeBps: number;
    brandFeeBps: number;
    offPlatform: boolean;
    note: string | null;
  } | null;
  history: {
    id: string;
    status: FundingStatus;
    amountCents: number;
    currency: string;
    creatorFeeBps: number;
    brandFeeBps: number;
    offPlatform: boolean;
    note: string | null;
    releasedCents: number | null;
    returnedCents: number | null;
    createdAt: Date;
  }[];
  terms: { amountCents: number | null; currency: string };
  creatorName: string;
  payoutsReady: boolean;
  identity: { proven: boolean; vouched: boolean };
  creatorId: string;
  termsCurrent: boolean;
  verdict: ReleaseVerdict;
  killEarned: boolean;
  roundsLeft: number;
}) {
  const configured = stripeConfigured();

  return (
    <div className="flex flex-col gap-5">
      {!configured && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-snug text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Stripe isn&apos;t configured on this deployment, so nothing here can
          charge or pay. You can still record money that moved another way.
        </p>
      )}
      {configured && stripeTestMode() && (
        <p className="rounded-lg border border-neutral-300 bg-neutral-50 px-4 py-3 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-400">
          Stripe is in test mode. Nothing charged here is real money.
        </p>
      )}

      {!live ? (
        <div>
          <p className="text-sm text-neutral-500">
            No money is committed to this deal.{" "}
            {terms.amountCents
              ? `Asking ${new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: terms.currency,
                  maximumFractionDigits: 0,
                }).format(terms.amountCents / 100)} would put it at Stripe before ${creatorName} makes anything.`
              : "Put an amount on the terms first."}
          </p>
          {!termsCurrent && (
            <p className={hint}>
              {creatorName} hasn&apos;t approved these terms, so the brand
              can&apos;t be asked to pay them yet.
            </p>
          )}
          {terms.amountCents != null && termsCurrent && (
            <form action={openDealFunding} className="mt-3">
              <input type="hidden" name="dealId" value={dealId} />
              <SubmitButton pending="Asking…">Ask the brand to fund it</SubmitButton>
            </form>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 px-4 py-4 dark:border-neutral-800">
          <p className="text-sm font-medium">{fundingLine(live)}</p>
          <p className={hint}>
            {brandChargeLine(live.amountCents, live.brandFeeBps, live.currency)}
          </p>
          <p className={hint}>
            {payoutLine(live.amountCents, live.creatorFeeBps, live.currency)}
          </p>
          <p className={hint}>
            Nspiire keeps{" "}
            {new Intl.NumberFormat("en-US", {
              style: "currency",
              currency: live.currency,
            }).format(
              dealSplit(live.amountCents, live.creatorFeeBps, live.brandFeeBps)
                .platformCents / 100,
            )}{" "}
            — {describeFee(live.creatorFeeBps)} from {creatorName} and{" "}
            {describeFee(live.brandFeeBps)} from the brand, both fixed when this
            funding was opened.
          </p>
          {live.note && (
            <p className="mt-2 text-xs italic text-neutral-500">{live.note}</p>
          )}

          {live.status === "AWAITING" && (
            <div className="mt-4 flex flex-col gap-4 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <p className="text-xs text-neutral-500">
                The brand pays from their own review page. {creatorName}{" "}
                can&apos;t submit a cut until it lands — which is the point, not
                a limitation.
              </p>
              <form action={recordOffPlatformFunding} className="flex flex-col gap-2">
                <input type="hidden" name="dealId" value={dealId} />
                <input type="hidden" name="fundingId" value={live.id} />
                <label className={label}>Or record money that arrived another way</label>
                <input
                  name="note"
                  className={field}
                  placeholder="Bank transfer, received 27 Nov, ref 8821"
                  maxLength={500}
                />
                <p className={hint}>
                  Required. This note is the only record of a payment Stripe
                  never saw.
                </p>
                <SubmitButton variant="secondary" pending="Recording…">
                  Mark it funded
                </SubmitButton>
              </form>
              <form action={voidFunding}>
                <input type="hidden" name="dealId" value={dealId} />
                <input type="hidden" name="fundingId" value={live.id} />
                <button type="submit" className={ghostBtn}>
                  Cancel the request
                </button>
              </form>
            </div>
          )}

          {!identity.proven && !identity.vouched && (
            <p className="mt-4 border-t border-neutral-200 pt-4 text-sm text-neutral-600 dark:border-neutral-800 dark:text-neutral-300">
              Nobody has established that {creatorName} is the creator this
              brand bought: no connected account proves their handle, and no
              operator has vouched for them. This money cannot be released
              until one of those is true.{" "}
              <Link href={`/creators/${creatorId}`} className="underline">
                Their page
              </Link>{" "}
              is where to do either.
            </p>
          )}

          {live.status === "FUNDED" && (
            <div className="mt-4 flex flex-col gap-5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <div>
                <p className="text-xs uppercase tracking-wide text-neutral-400">
                  Before releasing
                </p>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                  {verdict.line}
                </p>
                {verdict.allow && verdict.confidence === "unchecked" && (
                  <p className={hint}>
                    Nothing is proving the post exists. Releasing is your
                    judgement, not the system&apos;s.
                  </p>
                )}
                {verdict.allow && verdict.caveat && (
                  <p className={hint}>{verdict.caveat}</p>
                )}
                {!payoutsReady && !live.offPlatform && (
                  <p className={hint}>
                    {creatorName} hasn&apos;t finished payout setup with Stripe,
                    so there is nowhere to send this yet.
                  </p>
                )}
              </div>

              {verdict.allow && (
                <form action={releaseFunding}>
                  <input type="hidden" name="dealId" value={dealId} />
                  <input type="hidden" name="fundingId" value={live.id} />
                  <SubmitButton pending="Paying…">
                    Pay {creatorName}{" "}
                    {new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency: live.currency,
                      maximumFractionDigits: 0,
                    }).format(
                      dealSplit(
                        live.amountCents,
                        live.creatorFeeBps,
                        live.brandFeeBps,
                      ).netCents / 100,
                    )}
                  </SubmitButton>
                </form>
              )}

              <div>
                <p className="text-xs uppercase tracking-wide text-neutral-400">
                  If the brand rejected the work
                </p>
                <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-300">
                  {killEarned
                    ? `Earned: ${creatorName} gets ${new Intl.NumberFormat("en-US", {
                        style: "currency",
                        currency: live.currency,
                        maximumFractionDigits: 0,
                      }).format(killSplit(live.amountCents).creatorCents / 100)} whole — no cut taken — and the rest goes back.`
                    : left > 0
                      ? `Not yet. The brand still has ${left} revision ${
                          left === 1 ? "round" : "rounds"
                        }, or ${REVIEW_DAYS} working days to answer a cut.`
                      : `Not yet — no cut has been sent back and nothing is past ${REVIEW_DAYS} working days.`}
                </p>
                {killEarned && (
                  <form action={releaseKillFee} className="mt-3 flex flex-col gap-2">
                    <input type="hidden" name="dealId" value={dealId} />
                    <input type="hidden" name="fundingId" value={live.id} />
                    <input
                      name="note"
                      className={field}
                      placeholder="Why it was rejected — both sides see this"
                      maxLength={500}
                    />
                    <SubmitButton variant="secondary" pending="Splitting…">
                      Pay the {describeFee(KILL_FEE_BPS)} kill fee, return the rest
                    </SubmitButton>
                  </form>
                )}
              </div>

              <form
                action={returnFunding}
                className="flex flex-col gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800"
              >
                <input type="hidden" name="dealId" value={dealId} />
                <input type="hidden" name="fundingId" value={live.id} />
                <label className={label}>Give it all back</label>
                <input
                  name="note"
                  className={field}
                  placeholder="Why — both sides see this"
                  maxLength={500}
                />
                <p className={hint}>
                  The creator never posted, or the deal died. Nothing to{" "}
                  {creatorName}, nothing to Nspiire.
                </p>
                <button type="submit" className={ghostBtn}>
                  Return the full amount
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-wide text-neutral-400">Before this</p>
          <ul className="mt-2 flex flex-col gap-2">
            {history.map((f) => (
              <li key={f.id} className="text-xs text-neutral-500">
                {f.createdAt.toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                })}
                {" · "}
                {fundingLine(f)}
                {f.note ? ` — ${f.note}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
