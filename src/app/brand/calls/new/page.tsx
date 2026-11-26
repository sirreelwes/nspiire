import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { CallComposer } from "../composer";

export const dynamic = "force-dynamic";

/**
 * The page a brand writes a call on.
 *
 * Reachable while an application is still pending — see the note in
 * ./actions.ts on why writing is open and publishing is not.
 */
export default async function NewCallPage(props: PageProps<"/brand/calls/new">) {
  const account = await requireBrandAccount();
  const { error } = await props.searchParams;
  const music = account.kind === "MUSIC";

  const briefs = music
    ? await prisma.soundBrief.findMany({
        where: { brandAccountId: account.id },
        orderBy: { createdAt: "desc" },
        select: { id: true, artistName: true, mood: true },
      })
    : [];

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/brand/calls" className="text-base underline underline-offset-4">
          Your calls
        </Link>
      </header>

      <div className="rule-accent" />
      <h1 className="mt-6 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Put out a call
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        Say what you&apos;re making and who you want in it. Every creator on
        Nspiire sees it, and the ones who want it raise a hand — you pick from
        whoever does.
        {account.membership !== "ACTIVE" && (
          <>
            {" "}
            Your first call comes past me before it goes out, so I know
            what&apos;s being sent to them.
          </>
        )}
      </p>

      {error === "missing" && (
        <p className="mt-6 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-base text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          I need the headline and who you&apos;re looking for. Everything else
          can wait.
        </p>
      )}

      <CallComposer
        brandAccountId={account.id}
        companyName={account.companyName}
        music={music}
        briefs={briefs}
      />
    </main>
  );
}
