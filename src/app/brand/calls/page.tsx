import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { CallCard } from "@/components/CallPoster";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { brandSignOut } from "../actions";

export const dynamic = "force-dynamic";

/**
 * Every call this company has put out.
 *
 * Same card the creators see, with one line added saying where it stands —
 * so a brand is never looking at a different representation of its own call
 * than the people it is addressed to.
 */
export default async function BrandCallsPage() {
  const account = await requireBrandAccount();

  const calls = await prisma.call.findMany({
    where: { brandAccountId: account.id },
    include: {
      brandAccount: { select: { companyName: true } },
      brief: { select: { artistName: true, trackUrl: true } },
      applications: { select: { status: true } },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link href="/brand" className="text-base underline underline-offset-4">
          {account.companyName}
        </Link>
        <form action={brandSignOut} className="ml-auto">
          <button type="submit" className="text-base text-neutral-500 underline underline-offset-4">
            Sign out
          </button>
        </form>
      </header>

      <div className="rule-accent" />
      <h1 className="mt-6 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Your calls
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        {calls.length === 0
          ? "Nothing out yet. A call takes two lines and reaches every creator on Nspiire."
          : "What you've put out, and who answered."}
      </p>

      <div className="mt-8">
        <Link href="/brand/calls/new" className={arch("primary", "lg")}>
          Put out a call
        </Link>
      </div>

      {calls.length > 0 && (
        <ul className="mt-12 flex flex-col gap-8">
          {calls.map((c) => {
            const raised = c.applications.filter((a) => a.status === "RAISED").length;
            const chosen = c.applications.filter((a) => a.status === "CHOSEN").length;
            return (
              <CallCard
                key={c.id}
                call={c}
                href={`/brand/calls/${c.id}`}
                chosenCount={chosen}
                standing={standing(c.status, raised, chosen)}
              />
            );
          })}
        </ul>
      )}
    </main>
  );
}

/**
 * Where a call stands, in one phrase.
 *
 * Hands raised is the number that decides whether the brand opens it, so it
 * is the number that gets said. "Pending review" is written as a person doing
 * something rather than a state, because that is what it is.
 */
function standing(status: string, raised: number, chosen: number): string {
  const hands =
    raised === 0 ? "" : ` · ${raised} ${raised === 1 ? "hand up" : "hands up"}`;
  const picked = chosen === 0 ? "" : ` · ${chosen} chosen`;

  switch (status) {
    case "PENDING":
      return "With Nspiire — not out yet";
    case "OPEN":
      return `Live${hands}${picked}`;
    case "CLOSED":
      return `Closed${picked}`;
    case "DECLINED":
      return "Not going out";
    default:
      return status;
  }
}
