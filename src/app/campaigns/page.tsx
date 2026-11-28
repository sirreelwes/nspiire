import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo, LogoMark, LogoType } from "@/components/Logo";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { TierList } from "@/components/Tiers";
import { hasDatabase } from "@/lib/prisma";
import { optionalCreator } from "@/lib/auth/creator";
import { findPublicCalls } from "@/lib/calls/public";
import { byProminence } from "@/lib/calls/prominence";
import {
  effectiveRequirements,
  requirementsLine,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Nspiired Campaigns",
  description:
    "Brands posting what they're looking for — what each call pays and the audience it needs.",
};

/**
 * Where "Get Nspiired" lands: the campaign calls themselves.
 *
 * PUBLIC — no account needed, listed in src/proxy.ts. A stranger is shown the
 * demand first and asked to join second, because a feed of real calls with
 * real pay on them is the pitch; four paragraphs about it were not.
 *
 * Only PUBLIC calls are here. A brand that limited its call to qualified
 * creators has said it does not want it on a page anyone can read.
 *
 * Each card says what it pays and how many followers it needs. Tapping one
 * opens /campaigns/[id], which is the join prompt. A signed-in member is sent
 * to their own feed instead, which shows them what their membership can see.
 */
export default async function CampaignsPage() {
  if (await optionalCreator()) redirect("/creator/calls");

  const calls = hasDatabase ? (await findPublicCalls()).sort(byProminence) : [];

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link
          href="/creator/login"
          className="text-base underline underline-offset-4"
        >
          Sign in
        </Link>
      </header>

      {/* The heading is the logo, extended: the real NSPIIRE lockup with a
          D set after it in the same type, and CAMPAIGNS in the wordmark's
          face and tracking. Read out as one phrase. Centred: on a phone as
          two lines (one line would need type too small to read as the
          mark), from sm up as one line with both words the same size. The
          lockup's own 0.3em padding-left balances its trailing tracking, so
          centring the boxes centres the ink. The top padding reserves room
          for the arch, which sits above the cap line. */}
      <h1
        aria-label="Nspiired Campaigns"
        className="flex flex-col items-center gap-y-2 pt-3 text-center uppercase"
      >
        <span aria-hidden="true" className="flex flex-col items-center gap-y-2 sm:hidden">
          <Logo size={38} suffix="D" label="Nspiired" />
          <LogoType size={20}>Campaigns</LogoType>
        </span>
        <span aria-hidden="true" className="hidden items-baseline sm:flex">
          <Logo size={30} suffix="D" label="Nspiired" />
          <LogoType size={30}>Campaigns</LogoType>
        </span>
      </h1>
      <p className="mx-auto mt-5 max-w-xl text-center text-lg leading-snug text-neutral-500">
        Brands saying what they&apos;re looking for, what it pays, and how big
        an audience they need. Tap one to see the brief.
      </p>

      {calls.length === 0 ? (
        <p className="mt-10 text-lg leading-snug text-neutral-500">
          Nothing open right now. Join and you&apos;ll see new calls the moment
          they go out.
        </p>
      ) : (
        <ul className="mt-10 flex flex-col gap-8">
          {calls.map((call) => (
            <CallCard
              key={call.id}
              call={call}
              href={`/campaigns/${call.id}`}
              chosenCount={call._count.applications}
              requirement={requirementsLine(
                effectiveRequirements(call.requirements),
              )}
            />
          ))}
        </ul>
      )}

      <section className="mt-16 border-t border-neutral-200 pt-10 dark:border-neutral-800">
        <h2 className="font-display text-2xl font-medium tracking-tight">
          Joining is free
        </h2>
        <p className="mt-2 text-base leading-snug text-neutral-500">
          Three memberships. Your audience decides which one is free for you.
        </p>
        <div className="mt-6">
          <TierList />
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href="/creator/apply" className={arch("primary", "md")}>
            Join Nspiire
          </Link>
          <Link
            href="/creator/start"
            className="text-base underline underline-offset-4"
          >
            How it works
          </Link>
        </div>
      </section>
    </main>
  );
}
