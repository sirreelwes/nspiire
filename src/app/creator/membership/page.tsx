import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { IrisGreeting } from "@/components/Iris";
import { arch } from "@/components/Button";
import { requireCreatorForPaywall } from "@/lib/auth/creator";
import {
  BILLING_OPEN,
  HOUSE_LINE,
  bestAccount,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Your membership",
};

/**
 * Where a creator is told what Nspiire costs them, and why.
 *
 * The second page under /creator that does not go through requireCreator():
 * requireCreator() is what sends an unpaid creator here, so calling it would
 * loop. requireCreatorForPaywall() is the same session and membership check
 * without the access one — see lib/auth/creator.ts.
 *
 * Three things this page has to be straight about, because they are the three
 * a creator could otherwise feel tricked by:
 *
 *   1. Audience makes it free, and growing into that is permanent. Nobody who
 *      clears the line is ever charged, and nothing cancels a subscription on
 *      their behalf if they grow — that is theirs to do, and it is said here.
 *   2. Paying does NOT buy work. Membership is the door; each campaign sets
 *      the audience it wants, and a subscription cannot talk a brand into
 *      taking somebody it asked not to see. A paywall that implied otherwise
 *      would be selling access to deals that aren't on offer.
 *   3. Right now there is nothing to pay. BILLING_OPEN is false, there is no
 *      checkout, and every creator under the line is in for free until there
 *      is — so this page says so rather than showing a dead button.
 */
export default async function CreatorMembershipPage() {
  const creator = await requireCreatorForPaywall();
  const firstName = creator.name.split(" ")[0];
  const standing = creator.standing;
  const best = bestAccount(creator.audience);

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-5 py-14">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <div className="mt-10">
        <IrisGreeting>
          {standing === "FREE_BY_REACH" ? (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Nspiire is free for you.
              </span>
            </p>
          ) : standing === "PAID" ? (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Your membership is paid up.
              </span>
            </p>
          ) : (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Here&apos;s where your membership stands.
              </span>
            </p>
          )}
        </IrisGreeting>
      </div>

      <h1 className="mt-10 font-display text-4xl font-medium leading-[1.05] tracking-tight">
        {standing === "FREE_BY_REACH"
          ? "Your audience covers it."
          : `${membershipPrice()} a month, under ${HOUSE_LINE}.`}
      </h1>

      {standing === "FREE_BY_REACH" ? (
        <>
          <p className="mt-6 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
            Nspiire is free with {HOUSE_LINE}
            {best?.followerCount != null && (
              <>
                , and you have{" "}
                {best.followerCount.toLocaleString("en-US")} on{" "}
                {platformLabel(best.platform)}
              </>
            )}
            . There is nothing to pay and nothing to set up.
          </p>
          <p className="mt-4 text-lg leading-snug text-neutral-500">
            It stays that way while your numbers do. If an account ever drops
            under the line I&apos;ll tell you here before anything changes —
            you will not find out from a charge.
          </p>
        </>
      ) : (
        <>
          <p className="mt-6 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
            Membership is free for creators with {HOUSE_LINE}. Your accounts
            are under that, so Nspiire is {membershipPrice()} a month — and the
            moment one of them clears the line it goes back to free and stays
            free.
          </p>

          {creator.audience.length > 0 && (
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

          {/* The honest limit, before the price and not after it. A creator
              should not pay and then discover what paying is not. */}
          <div className="mt-8 rounded-2xl border border-neutral-200 px-6 py-6 dark:border-neutral-800">
            <p className="font-display text-xl font-medium">
              What it does and doesn&apos;t get you
            </p>
            <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              It keeps your account, your rates and every open call in front of
              you. What it cannot do is talk a brand into taking you: each
              campaign names the audience it is looking for, and if yours is
              under that one, raising your hand there stays closed whether you
              pay or not.
            </p>
            <p className="mt-3 text-base leading-relaxed text-neutral-500">
              So if your numbers are a long way under, the honest answer is to
              grow first and come back. I would rather say that than take{" "}
              {membershipPrice()} off you every month for a feed you can only
              read.
            </p>
          </div>

          {BILLING_OPEN ? (
            /* There is no checkout yet, so this branch is unreachable and
               deliberately empty of a button: whoever wires Stripe puts the
               real one here, and until they do an unpayable button is worse
               than none. See BILLING_OPEN in lib/creators/standing.ts. */
            <p className="mt-8 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
              Write to wes@vermardesign.com and we&apos;ll set your membership
              up by hand.
            </p>
          ) : (
            <div className="mt-8 rounded-2xl border border-[var(--logo-accent)] px-6 py-6">
              <p className="font-display text-xl font-medium">
                Nothing to pay today.
              </p>
              <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
                We haven&apos;t opened subscriptions yet, so you are in with
                everything working and nothing owed. When that changes
                you&apos;ll hear it from us first, at {creator.email}, and
                you&apos;ll decide then.
              </p>
            </div>
          )}
        </>
      )}

      <div className="mt-12 flex flex-wrap gap-3 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <Link href="/creator" className={arch("primary", "md")}>
          Back to my account
        </Link>
        <Link href="/creator/calls" className={arch("secondary", "md")}>
          Open calls
        </Link>
      </div>
    </main>
  );
}
