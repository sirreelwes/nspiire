import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { ALERT } from "@/components/console-ui";
import { CallComposer } from "../../composer";

export const dynamic = "force-dynamic";

/**
 * Changing a call that is already written.
 *
 * The same composer as /brand/calls/new, filled in. A brand looking at two
 * hands up on a call that asked for the wrong thing needs to fix the call,
 * and the alternative — close it, write another — strands the creators who
 * already answered on a dead row.
 */
export default async function EditCallPage(
  props: PageProps<"/brand/calls/[id]/edit">,
) {
  const account = await requireBrandAccount();
  const { id } = await props.params;
  const { error } = await props.searchParams;

  const call = await prisma.call.findFirst({
    // Scoped on the session's account: a call id in the URL must not open
    // somebody else's campaign for editing.
    where: { id, brandAccountId: account.id },
    include: { _count: { select: { applications: true } } },
  });
  if (!call) notFound();

  const briefs =
    account.kind === "MUSIC"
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
          href={`/brand/calls/${call.id}`}
          className="truncate font-display text-lg font-medium transition-colors hover:text-[var(--orange)]"
        >
          Back to the call
        </Link>
      </header>

      <h1 className="font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Tweak the call
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-[var(--ink-soft)]">
        {call.status === "OPEN"
          ? "This one is live. Saving changes it where the creators are looking at it, straight away."
          : call.status === "DECLINED"
            ? "This one didn't go out. Change what needs changing and we'll read it again."
            : call.status === "CLOSED"
              ? "This call is closed, so nobody new will see the changes."
              : "It hasn't gone out yet, so nobody has seen it."}
        {call._count.applications > 0 && (
          <>
            {" "}
            The {call._count.applications === 1 ? "hand" : "hands"} already up
            {call._count.applications === 1 ? " stays" : " stay"} up —
            nobody&apos;s answer gets thrown away because the question moved.
          </>
        )}
      </p>

      {error === "missing" && (
        <p className={`mt-6 ${ALERT}`}>
          We need the headline and who you&apos;re looking for.
        </p>
      )}

      <CallComposer
        brandAccountId={account.id}
        companyName={account.companyName}
        logoSvg={account.brand?.logoSvg}
        brand={account.brand}
        music={account.kind === "MUSIC"}
        briefs={briefs}
        existing={{
          id: call.id,
          title: call.title,
          vibe: call.vibe,
          looking: call.looking,
          format: call.format,
          deliverables: call.deliverables,
          lookbookUrl: call.lookbookUrl,
          requirements: call.requirements,
          visibility: call.visibility,
          payMinCents: call.payMinCents,
          payMaxCents: call.payMaxCents,
          payByPlatform: call.payByPlatform,
          budgetCents: call.budgetCents,
          postingWindow: call.postingWindow,
          spots: call.spots,
          status: call.status,
        }}
      />
      </div>
    </main>
  );
}
