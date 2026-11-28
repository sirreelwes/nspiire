import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { IrisGreeting } from "@/components/Iris";
import { arch } from "@/components/Button";
import { TierList } from "@/components/Tiers";
import { requireCreator } from "@/lib/auth/creator";
import {
  BILLING_OPEN,
  HOUSE_LINE,
  MEMBERSHIP_CONTACT,
  TIER_LABELS,
  bestAccount,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Your membership",
};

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

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-14">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <div className="mt-10">
        <IrisGreeting>
          <p>
            Hi {firstName}.{" "}
            <span className="text-neutral-500">
              You&apos;re on {TIER_LABELS[tier]}.
            </span>
          </p>
        </IrisGreeting>
      </div>

      <h1 className="mt-10 font-display text-4xl font-medium leading-[1.05] tracking-tight">
        {tier === "PRO"
          ? "Your audience covers it."
          : tier === "PAID"
            ? "Your membership is paid up."
            : "Free, with the headlines."}
      </h1>

      <p className="mt-6 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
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
            nothing is owed. If an account ever drops under the line I&apos;ll
            tell you here before anything changes.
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

      {tier !== "PRO" && creator.audience.length > 0 && (
        <ul className="mt-6 flex flex-col gap-1">
          {creator.audience.map((a) => (
            <li
              key={`${a.platform}-${a.followerCount ?? "none"}`}
              className="text-base text-neutral-500"
            >
              {platformLabel(a.platform)}:{" "}
              {a.followerCount == null
                ? "no number on file"
                : `${a.followerCount.toLocaleString("en-US")} followers`}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-10">
        <TierList current={tier} />
      </div>

      {tier === "FREE" && (
        <>
          {/* The honest limit, before the price and not after it. */}
          <div className="mt-8 rounded-2xl border border-neutral-200 px-6 py-6 dark:border-neutral-800">
            <p className="font-display text-xl font-medium">
              What Paid doesn&apos;t get you
            </p>
            <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              It cannot talk a brand into taking you. Each campaign names the
              audience it is looking for, and if yours is under that one,
              raising your hand there stays closed whether you pay or not. If
              your numbers are a long way under, the honest answer is to grow
              first — Pro is free when you get there.
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-[var(--logo-accent)] px-6 py-6">
            <p className="font-display text-xl font-medium">
              Upgrade to Paid
            </p>
            <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              {BILLING_OPEN
                ? `Membership is ${membershipPrice()} a month.`
                : "We haven't opened online checkout yet."}{" "}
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
          </div>
        </>
      )}

      <div className="mt-12 flex flex-wrap gap-3 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <Link href="/creator/calls" className={arch("primary", "md")}>
          Campaign calls
        </Link>
        <Link href="/creator" className={arch("secondary", "md")}>
          Back to my account
        </Link>
      </div>
    </main>
  );
}
