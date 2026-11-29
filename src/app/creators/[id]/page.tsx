import { ConsoleNav } from "@/components/ConsoleNav";
import { requireOperator } from "@/lib/auth/operator";
import { notFound } from "next/navigation";
import { prisma, hasDatabase } from "@/lib/prisma";
import { parseGuardrails } from "@/lib/deals/guardrails";
import { parseMetrics, formatCount, formatRate } from "@/lib/creators/metrics";
import { formatMoney } from "@/lib/deals/terms";
import {
  Crumb,
  ErrorBanner,
  NotConnected,
  Section,
  field,
  ghostBtn,
  hint,
  label,
  primaryBtn,
} from "@/app/deals/ui";
import {
  inviteCreator,
  saveManualMetrics,
  vouchForCreator,
  withdrawCreatorVouch,
} from "@/app/creators/actions";
import { accountIsProven, creatorIdentity, provenFirst } from "@/lib/tiktok/identity";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function CreatorPage(props: PageProps<"/creators/[id]">) {
  await requireOperator();

  const { id } = await props.params;
  const { error, connected, invite, mismatch, claimed } = await props.searchParams;
  const inviteUrl =
    typeof invite === "string" && invite ? await inviteUrlFor(invite) : null;

  if (!hasDatabase) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10">
        <NotConnected />
      </main>
    );
  }

  const creator = await prisma.creator.findUnique({
    where: { id },
    include: {
      socials: true,
    },
  });
  if (!creator) notFound();

  const guardrails = parseGuardrails(creator.guardrails);
  const who = creatorIdentity(creator);
  const socials = provenFirst(creator.socials);
  const primary = socials[0];
  // Onboarding writes followerCount to its own column and leaves metrics empty,
  // so fall back to the column rather than showing a dash for a number we have.
  const stored = parseMetrics(primary?.metrics);
  const metrics = {
    ...stored,
    followerCount: stored.followerCount ?? primary?.followerCount ?? null,
  };
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:py-14">
      <ConsoleNav current="/creators" />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {creator.name}
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            {creator.niche ?? "No niche set"}
            {primary ? ` · @${primary.handle} on ${primary.platform.toLowerCase()}` : ""}
          </p>
        </div>
      </div>

      <ErrorBanner message={typeof error === "string" ? error : undefined} />
      {connected === "tiktok" && (
        <p className="mt-6 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
          TikTok connected — metrics synced.
        </p>
      )}
      {typeof mismatch === "string" && (
        <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Connected {mismatch}, which is not{" "}
          {typeof claimed === "string" ? claimed : "the handle on this row"}.
          Both accounts are listed below; nothing was overwritten. Worth
          finding out which one this person actually has before any money
          moves.
        </p>
      )}

      <div className="mt-10 flex flex-col gap-12">
        <Section title="Identity">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            {who.proven
              ? "A connected account proves this handle: the @username TikTok returned for the account that authorized matches what this creator claims."
              : who.vouched
                ? "No connected account proves this handle. An operator vouched for them instead, and every release says so."
                : "Nothing establishes who this is. The handle below is what somebody typed, and no account has confirmed it. Money cannot be released."}
          </p>

          <ul className="mt-4 flex flex-col gap-2">
            {socials.map((a) => (
              <li key={a.id} className="text-sm">
                <span className="font-medium">@{a.handle}</span>{" "}
                <span className="text-neutral-500">
                  on {a.platform.toLowerCase()} —{" "}
                  {accountIsProven(a) ? (
                    <span className="text-emerald-700 dark:text-emerald-500">
                      proven by the platform
                    </span>
                  ) : a.verifiedHandle ? (
                    <strong className="font-medium text-amber-700 dark:text-amber-500">
                      the account that authorized is @{a.verifiedHandle}, not
                      this one
                    </strong>
                  ) : (
                    "a claim, never checked"
                  )}
                </span>
              </li>
            ))}
            {socials.length === 0 && (
              <li className="text-sm text-neutral-500">No accounts on this creator.</li>
            )}
          </ul>

          {creator.identityVouchedAt ? (
            <div className="mt-6 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <p className="text-sm text-neutral-600 dark:text-neutral-300">
                Vouched on{" "}
                {creator.identityVouchedAt.toISOString().slice(0, 10)} by{" "}
                {creator.identityVouchedBy ?? "an operator"}:{" "}
                “{creator.identityVouchedNote ?? "no note"}”
              </p>
              <form action={withdrawCreatorVouch} className="mt-3">
                <input type="hidden" name="creatorId" value={creator.id} />
                <button type="submit" className={ghostBtn}>
                  Withdraw the vouch
                </button>
              </form>
            </div>
          ) : (
            <form
              action={vouchForCreator}
              className="mt-6 flex flex-col gap-3 border-t border-neutral-200 pt-4 dark:border-neutral-800"
            >
              <input type="hidden" name="creatorId" value={creator.id} />
              <label className={label} htmlFor="vouch-note">
                Vouch for this person
              </label>
              <input
                id="vouch-note"
                name="note"
                className={field}
                placeholder="How did you satisfy yourself? A video call, a DM from the account…"
                maxLength={500}
              />
              <p className={hint}>
                Only for a creator who cannot prove it through the platform —
                no TikTok to connect, or a handle on a platform nobody has
                integrated. The connect button is better evidence and is the
                first thing to try. Releases made on a vouch are labelled as
                such on the deal.
              </p>
              <button type="submit" className={primaryBtn}>
                Vouch
              </button>
            </form>
          )}
        </Section>

        <Section title="Audience">
          {primary ? (
            <>
              <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
                <Stat term="Followers" value={formatCount(metrics.followerCount)} />
                <Stat term="Avg views" value={formatCount(metrics.avgViews)} />
                <Stat
                  term="Engagement / followers"
                  value={formatRate(metrics.engagementRateByFollowers)}
                />
                <Stat
                  term="Engagement / views"
                  value={formatRate(metrics.engagementRateByViews)}
                />
              </dl>
              <p className={`${hint} mt-4`}>
                {metrics.sampleSize > 0
                  ? `Averaged over ${metrics.sampleSize} recent post${metrics.sampleSize === 1 ? "" : "s"}. `
                  : "No posts sampled yet. "}
                {metrics.source === "tiktok-api" ? (
                  <>Synced from TikTok{primary.lastSyncedAt ? ` on ${primary.lastSyncedAt.toISOString().slice(0, 10)}` : ""}.</>
                ) : (
                  <strong className="font-medium text-amber-700 dark:text-amber-500">
                    Entered by hand — not synced. Connect TikTok to replace these with
                    real numbers.
                  </strong>
                )}
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                {/* A plain <a>, not <Link>. This GET has side effects — it
                    mints a CSRF state and sets a cookie — and Link prefetches
                    its href on hover, firing that off before anyone clicks. */}
                <a
                  href={`/api/tiktok/connect?creatorId=${creator.id}`}
                  className={primaryBtn}
                >
                  {metrics.source === "tiktok-api" ? "Reconnect TikTok" : "Connect TikTok"}
                </a>
              </div>

              <details className="mt-8">
                <summary className="cursor-pointer text-sm text-neutral-500">
                  Enter metrics by hand
                </summary>
                <form action={saveManualMetrics} className="mt-4 flex flex-col gap-4">
                  <input type="hidden" name="creatorId" value={creator.id} />
                  <input type="hidden" name="accountId" value={primary.id} />
                  <div className="grid gap-4 sm:grid-cols-3">
                    {/* Falls back to the column: an account synced before metrics existed,
                        or one onboarded by hand, has followerCount set and metrics empty.
                        Prefilling from metrics alone renders this blank, and saving a
                        blank field writes null straight over the real number. */}
                    <Field name="followerCount" label="Followers" defaultValue={metrics.followerCount ?? primary.followerCount} />
                    <Field name="avgViews" label="Avg views / post" defaultValue={metrics.avgViews} />
                    <Field name="sampleSize" label="Posts averaged" defaultValue={metrics.sampleSize} />
                    <Field name="avgLikes" label="Avg likes" defaultValue={metrics.avgLikes} />
                    <Field name="avgComments" label="Avg comments" defaultValue={metrics.avgComments} />
                    <Field name="avgShares" label="Avg shares" defaultValue={metrics.avgShares} />
                  </div>
                  <p className={hint}>
                    From {creator.name.split(" ")[0]}&apos;s own TikTok analytics.
                    Engagement rates are computed from these, not entered.
                  </p>
                  <button type="submit" className={`${ghostBtn} self-start`}>
                    Save metrics
                  </button>
                </form>
              </details>
            </>
          ) : (
            <p className="text-sm text-neutral-500">
              No social accounts on file for this creator.
            </p>
          )}
        </Section>

        {/*
          Account access. There is no mail provider wired up, so this hands the
          operator a link to send rather than pretending to email one. Inviting
          again replaces the outstanding token, which is also how you revoke a
          link you sent to the wrong place.
        */}
        <Section title="Account access">
          {invite && typeof invite === "string" ? (
            <div className="rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
              <p className="text-base font-medium">
                Invite link — send this to {creator.name}
              </p>
              <p
                className="mt-3 break-all rounded-lg bg-neutral-100 px-4 py-3 font-mono text-sm dark:bg-neutral-900"
              >
                {inviteUrl}
              </p>
              <p className={`${hint} mt-3`}>
                Single use, expires in 7 days. It is shown once — reissue below
                if you lose it, which also kills this one.
              </p>
            </div>
          ) : (
            <p className="text-base text-neutral-600 dark:text-neutral-300">
              {creator.passwordHash
                ? `${creator.name} has an account and can sign in at /creator/login.`
                : creator.inviteTokenExpiresAt &&
                    creator.inviteTokenExpiresAt.getTime() > Date.now()
                  ? "Invited — waiting for them to set a password."
                  : "No account yet. Invite them to set a password."}
            </p>
          )}

          <form action={inviteCreator} className="mt-4">
            <input type="hidden" name="creatorId" value={creator.id} />
            <button type="submit" className={ghostBtn}>
              {creator.passwordHash ? "Send a reset link" : "Create invite link"}
            </button>
          </form>
        </Section>

        <Section title="Guardrails">
          <dl className="grid grid-cols-2 gap-5 text-sm sm:grid-cols-4">
            <Stat term="Max usage" value={`${guardrails.maxUsageDays} days`} />
            <Stat term="Max exclusivity" value={`${guardrails.maxExclusivityDays} days`} />
            <Stat
              term="Formats"
              value={guardrails.offeredFormats.join(", ") || "—"}
            />
            <Stat
              term="Won't work with"
              value={guardrails.doNotWorkWith.join(", ") || "—"}
            />
          </dl>
          <p className={`${hint} mt-4`}>
            Floor rates:{" "}
            {Object.entries(guardrails.floorRatesCents)
              .map(([f, c]) => `${f} ${formatMoney(c)}`)
              .join(" · ") || "none set"}
          </p>
        </Section>
      </div>
    </main>
  );
}

function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-neutral-400">{term}</dt>
      <dd className="mt-1 break-words text-neutral-700 dark:text-neutral-300">{value}</dd>
    </div>
  );
}

function Field({
  name,
  label: labelText,
  defaultValue,
}: {
  name: string;
  label: string;
  defaultValue: number | null;
}) {
  return (
    <div>
      <label className={label} htmlFor={name}>
        {labelText}
      </label>
      <input
        id={name}
        name={name}
        className={field}
        inputMode="numeric"
        defaultValue={defaultValue ?? ""}
      />
    </div>
  );
}

/** Absolute URL for an invite, built from the request host — the operator
 *  copies this, so a relative path would be useless. */
async function inviteUrlFor(token: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "nspiire.com";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/creator/set-password?token=${encodeURIComponent(token)}`;
}
