import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { PageLead } from "@/components/PageLead";
import { arch } from "@/components/Button";
import { TierList } from "@/components/Tiers";
import { requireCreator } from "@/lib/auth/creator";
import {
  BILLING_OPEN,
  HOUSE_LINE,
  MEMBERSHIP_CONTACT,
  TIER_LABELS,
  bestAccount,
  freeByUncheckedReach,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Your membership",
};

/* A tint of the mark's accent, for grounds and hairlines. Written as
   color-mix against transparent rather than as a flat hex so one value works
   on white and on #0a0a0a — a baked cream ground goes muddy in dark mode,
   which is how this page previously ended up with flat 1px accent boxes that
   read as form validation. */
function accent(percent: number): string {
  return `color-mix(in srgb, var(--logo-accent) ${percent}%, transparent)`;
}

/**
 * The small tracked label that opens a block.
 *
 * The landing page's own device — a hairline in the accent with six words of
 * caps beside it — doing the work that `font-display text-xl` headings used
 * to do inside each box. It gives a section a top edge without a border, so
 * the page reads as laid out rather than as a stack of panels.
 */
function Eyebrow({
  children,
  tone = "accent",
}: {
  children: React.ReactNode;
  tone?: "accent" | "quiet";
}) {
  return (
    <p
      className={`flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] ${
        tone === "accent"
          ? "text-[var(--logo-accent)]"
          : "text-neutral-500 dark:text-neutral-400"
      }`}
    >
      <span
        aria-hidden="true"
        className="h-px w-6 shrink-0"
        style={{
          background:
            tone === "accent" ? "var(--logo-accent)" : accent(45),
        }}
      />
      {children}
    </p>
  );
}

/** A block of copy on a tinted ground, with its own tracked label. */
function Plate({
  label,
  title,
  children,
  tone = "accent",
}: {
  label: string;
  title: string;
  children: React.ReactNode;
  tone?: "accent" | "quiet";
}) {
  return (
    <section
      className="mt-10 rounded-3xl border px-6 py-7 sm:px-7"
      style={{
        borderColor: tone === "accent" ? accent(28) : accent(16),
        background: tone === "accent" ? accent(5) : "transparent",
      }}
    >
      <Eyebrow tone={tone}>{label}</Eyebrow>
      <h2 className="mt-4 font-display text-2xl font-medium leading-tight tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Where a creator is told which membership they're on, and what the other two
 * would change.
 *
 * Three things this page has to be straight about, because they are the three
 * a creator could otherwise feel tricked by:
 *
 *   1. Audience makes it free. Clear the house line and the account is Pro,
 *      for nothing, from that moment — and nothing cancels a subscription on
 *      their behalf if they grow; that is theirs to do, and it is said here.
 *   2. Paying does NOT buy work. Paid opens the full brief and the hand, but
 *      each campaign sets the audience it wants, and a subscription cannot
 *      talk a brand into taking somebody it asked not to see.
 *   3. There is no checkout yet. BILLING_OPEN is false, so upgrading is an
 *      email and an operator setting membershipPaidUntil by hand — said
 *      plainly rather than shown as a dead button.
 */
export default async function CreatorMembershipPage() {
  const creator = await requireCreator();
  const firstName = creator.name.split(" ")[0];
  const tier = creator.tier;
  const best = bestAccount(creator.audience);
  // Nothing from a platform on file. The line credits a synced figure only,
  // so this is what stands between them and the answer either way.
  const nothingSynced = creator.audience.every((a) => !a.synced);
  const wouldBeFree = freeByUncheckedReach(creator.audience);

  return (
    <main className="relative isolate mx-auto w-full max-w-xl flex-1 px-5 py-14">
      {/* The atmosphere the front page gets from its tile wall, at the weight
          a reading surface can carry: one soft bloom of the accent behind the
          opening line and nothing else. Decorative, so it is hidden from the
          tree and cannot take a pointer. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem]"
        style={{
          background: `radial-gradient(60% 50% at 50% 12%, ${accent(9)}, transparent 70%)`,
        }}
      />

      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <div className="mt-10">
        <PageLead>
          <p>
            Hi {firstName}.{" "}
            <span className="text-neutral-500">
              You&apos;re on {TIER_LABELS[tier]}.
            </span>
          </p>
        </PageLead>
      </div>

      <div className="mt-12">
        <Eyebrow>Your membership</Eyebrow>
      </div>

      <h1 className="mt-5 font-display text-5xl font-medium leading-[0.95] tracking-tight sm:text-6xl">
        {tier === "PRO"
          ? "Your audience covers it."
          : tier === "PAID"
            ? "Your membership is paid up."
            : "Free, with the headlines."}
      </h1>

      <p className="mt-7 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
        {tier === "PRO" ? (
          <>
            Pro is free with {HOUSE_LINE}
            {best?.followerCount != null && (
              <>
                , and you have {best.followerCount.toLocaleString("en-US")} on{" "}
                {platformLabel(best.platform)}
              </>
            )}
            . You see every call you qualify for, the full brief on each, and
            nothing is owed. If an account ever drops under the line
            you&apos;ll be told here before anything changes.
          </>
        ) : tier === "PAID" ? (
          <>
            You see the full brief on every public call and can raise your hand
            on any whose audience you meet. Clear {HOUSE_LINE} and you move to
            Pro, which is free — you&apos;d cancel the subscription yourself.
          </>
        ) : (
          <>
            You can browse every public campaign call, what it pays and the
            audience it needs. Paid, at {membershipPrice()} a month, opens the
            full brief and lets you raise your hand. Reach {HOUSE_LINE} and
            you&apos;re Pro, which is free.
          </>
        )}
      </p>

      {/* The three memberships, from the same list the public pages read, so
          a creator who compared them before signing up sees the same words
          back. The one they are on is marked inside it. */}
      <div className="mt-11">
        <Eyebrow tone="quiet">The three memberships</Eyebrow>
        <div className="mt-4">
          <TierList current={tier} />
        </div>
      </div>

      {/* Their accounts as a ledger rather than a bulleted list: platform in
          tracked caps on the left, the figure set in the display face and
          right-aligned, so two accounts can be compared against the line by
          scanning one column. */}
      {tier !== "PRO" && creator.audience.length > 0 && (
        <>
          <div className="mt-11">
            <Eyebrow tone="quiet">Your accounts</Eyebrow>
          </div>
          <ul className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {creator.audience.map((a) => (
              <li
                key={`${a.platform}-${a.followerCount ?? "none"}`}
                className="flex items-baseline justify-between gap-5 py-4"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
                    {platformLabel(a.platform)}
                  </p>
                  {/* Said on the row itself. A creator reading a figure that
                      clears the line, on a page telling them they are under
                      it, is owed the reason in the same breath. */}
                  {!a.synced && a.followerCount != null && (
                    <p className="mt-1 text-sm leading-snug text-amber-700 dark:text-amber-500">
                      your figure, not checked yet
                    </p>
                  )}
                </div>
                {a.followerCount == null ? (
                  <p className="shrink-0 text-base text-neutral-500">
                    no number on file
                  </p>
                ) : (
                  <p className="shrink-0 whitespace-nowrap">
                    <span className="font-display text-2xl font-medium tabular-nums tracking-tight">
                      {a.followerCount.toLocaleString("en-US")}
                    </span>
                    <span className="ml-2 text-sm text-neutral-500">
                      followers
                    </span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {tier !== "PRO" && nothingSynced && (
        <Plate
          label="One connection"
          title={
            wouldBeFree
              ? "Your numbers may already cover this."
              : "Your numbers aren’t checked yet."
          }
        >
          <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
            {wouldBeFree
              ? `What you told us at signup is over ${HOUSE_LINE} — and a figure typed into a form is not one we can hold a brand to, so the line does not count it yet. Connect TikTok and your follower count and your last posts are read from the platform itself. If it clears, you are Pro from that moment, for nothing.`
              : `The line is read off the platform rather than off the signup form. Connect TikTok and your follower count and your recent posts come from TikTok itself, so what you have counts for what it is — and if it clears ${HOUSE_LINE}, you are Pro.`}
          </p>
          <p className="mt-3 text-base leading-relaxed text-neutral-500">
            It is the same figure every call reads, which is what stops anyone
            answering one with a number they typed — including over you.
          </p>
          <a href="/api/tiktok/connect" className={arch("primary", "md", "mt-6")}>
            Connect TikTok
          </a>
        </Plate>
      )}

      {tier === "FREE" && (
        <>
          {/* The honest limit, before the price and not after it. Set quiet —
              hairline, no ground — because a caveat on a tinted panel reads as
              a disclaimer somebody was made to print. */}
          <Plate
            label="What it does"
            title="What Paid doesn’t get you"
            tone="quiet"
          >
            <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              It cannot talk a brand into taking you. Each campaign names the
              audience it is looking for, and if yours is under that one,
              raising your hand there stays closed whether you pay or not. If
              your numbers are a long way under, the honest answer is to grow
              first — Pro is free when you get there.
            </p>
          </Plate>

          <Plate label="Upgrade" title="Upgrade to Paid">
            {/* The price at display size, because it is the fact this block
                exists to deliver. A number a creator has to hunt for in a
                paragraph reads as one somebody hoped they would miss. */}
            <p className="mt-4 font-display font-medium leading-none tracking-tight">
              <span className="text-4xl tabular-nums sm:text-5xl">
                {membershipPrice()}
              </span>
              <span className="ml-2 text-base text-neutral-500">a month</span>
            </p>
            <p className="mt-4 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              {BILLING_OPEN
                ? "Checkout is open."
                : "We haven’t opened online checkout yet."}{" "}
              Write to{" "}
              <a
                href={`mailto:${MEMBERSHIP_CONTACT}?subject=${encodeURIComponent("Nspiire Paid membership")}`}
                className="underline underline-offset-4"
              >
                {MEMBERSHIP_CONTACT}
              </a>{" "}
              from {creator.email} and we&apos;ll set your membership up by
              hand.
            </p>
          </Plate>
        </>
      )}

      {/* The accent hairline closes the page the way it closes the front one,
          with the doors under it. */}
      <div className="mt-14">
        <div className="rule-accent" />
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/creator/calls" className={arch("primary", "md")}>
            Campaign calls
          </Link>
          <Link href="/creator" className={arch("secondary", "md")}>
            Back to my account
          </Link>
        </div>
      </div>
    </main>
  );
}
