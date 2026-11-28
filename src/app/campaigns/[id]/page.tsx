import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { Poster } from "@/components/CallPoster";
import { TierList } from "@/components/Tiers";
import { hasDatabase } from "@/lib/prisma";
import { optionalCreator } from "@/lib/auth/creator";
import { findPublicCall } from "@/lib/calls/public";
import { closesIn, posterSeed } from "@/lib/calls/poster";
import { payParts } from "@/lib/calls/match";
import {
  effectiveRequirements,
  requirementsLine,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

/**
 * A call, tapped by somebody who is not a member yet — the join prompt.
 *
 * It shows what the card already showed (who, what it pays, the audience it
 * needs) and then asks them to join to read the rest. Nothing from the brief
 * beyond the headline is on this page: the brand wrote it for members.
 *
 * A signed-in member never sees this; they are sent to the same call in their
 * own feed. A call the brand limited to qualified creators is a 404 here, the
 * same as one that never existed.
 */
export default async function CampaignPage(props: PageProps<"/campaigns/[id]">) {
  const { id } = await props.params;
  if (await optionalCreator()) redirect(`/creator/calls/${id}`);
  if (!hasDatabase) notFound();

  const call = await findPublicCall(id);
  if (!call) notFound();

  const pay = payParts(call);
  const needs = requirementsLine(effectiveRequirements(call.requirements));
  const closes = closesIn(call.closesAt);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/campaigns" className="text-base underline underline-offset-4">
          All calls
        </Link>
      </header>

      <div className="overflow-hidden rounded-[1.75rem] border border-neutral-200 dark:border-neutral-800">
        <Poster
          seed={posterSeed(call)}
          company={call.brandAccount.companyName}
          logoSvg={call.brandAccount.brand?.logoSvg}
          brand={call.brandAccount.brand}
          headline={call.title}
          format={call.format}
          pay={pay}
          tall
        />
      </div>

      <h1 className="sr-only">
        {call.title}
      </h1>
      {closes && (
        <p className="mt-3 text-base uppercase tracking-[0.14em] text-[var(--logo-accent)]">
          {closes}
        </p>
      )}

      <dl className="mt-8 grid gap-x-6 gap-y-6 border-t border-neutral-200 pt-8 sm:grid-cols-2 dark:border-neutral-800">
        <div>
          <dt className="text-sm uppercase tracking-[0.14em] text-neutral-400">
            Pays
          </dt>
          <dd className="mt-1 font-display text-xl font-medium">
            {pay ? `${pay.amount}${pay.unit ? ` ${pay.unit}` : ""}` : "Not listed"}
          </dd>
        </div>
        <div>
          <dt className="text-sm uppercase tracking-[0.14em] text-neutral-400">
            Followers needed
          </dt>
          <dd className="mt-1 font-display text-xl font-medium">{needs}</dd>
        </div>
      </dl>

      {/* The prompt. The whole reason this page exists, so it is the
          largest thing under the facts and it says what joining gets them
          before it asks for anything. */}
      <section className="mt-12 rounded-[1.75rem] border border-[var(--logo-accent)] px-6 py-8 sm:px-8">
        <h2 className="font-display text-3xl font-medium leading-tight tracking-tight">
          Join to see this call
        </h2>
        <p className="mt-3 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
          It&apos;s free to join. Members read what {call.brandAccount.companyName}{" "}
          is looking for, and creators with {needs} can put their hand up for
          it.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href="/creator/apply" className={arch("primary", "lg")}>
            Join Nspiire
          </Link>
          <Link
            href="/creator/login"
            className="text-base underline underline-offset-4"
          >
            I already have an account
          </Link>
        </div>
      </section>

      <section className="mt-12">
        <TierList />
      </section>
    </main>
  );
}
