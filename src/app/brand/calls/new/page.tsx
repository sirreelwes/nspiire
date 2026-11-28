import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { ALERT } from "@/components/console-ui";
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
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:py-12">
      <header className="mb-10 flex items-center gap-x-4 border-b border-[var(--line)] pb-5">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={30} />
        </Link>
        <Link
          href="/brand/calls"
          className="truncate font-display text-lg font-medium transition-colors hover:text-[var(--orange)]"
        >
          Your calls
        </Link>
      </header>

      <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Put out a call
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-[var(--ink-soft)]">
        Say what you&apos;re making and who you want in it. Every creator on
        Nspiire sees it, and the ones who want it raise a hand — you pick from
        whoever does.
        {account.membership !== "ACTIVE" && (
          <>
            {" "}
            Your first call gets read before it goes out, so we know
            what&apos;s being sent to them.
          </>
        )}
      </p>

      {error === "missing" && (
        <p className={`mt-6 ${ALERT}`}>
          We need the headline and who you&apos;re looking for. Everything
          else can wait.
        </p>
      )}

      <CallComposer
        brandAccountId={account.id}
        companyName={account.companyName}
        logoSvg={account.brand?.logoSvg}
        brand={account.brand}
        music={music}
        briefs={briefs}
      />
      </div>
    </main>
  );
}
