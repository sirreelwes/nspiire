import Link from "next/link";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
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
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10 sm:py-14">
      <header className="mb-10 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href="/" aria-label="Nspiire home page" className="shrink-0">
          <LogoMark size={34} />
        </Link>
        <Link
          href={`/brand/calls/${call.id}`}
          className="text-base underline underline-offset-4"
        >
          Back to the call
        </Link>
      </header>

      <div className="rule-accent" />
      <h1 className="mt-6 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Tweak the call
      </h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-neutral-500">
        {call.status === "OPEN"
          ? "This one is live. Saving changes it where the creators are looking at it, straight away."
          : call.status === "DECLINED"
            ? "I didn't put this one out. Change what needs changing and I'll read it again."
            : call.status === "CLOSED"
              ? "This call is closed, so nobody new will see the changes."
              : "It hasn't gone out yet, so nobody has seen it."}
        {call._count.applications > 0 && (
          <>
            {" "}
            The {call._count.applications === 1 ? "hand" : "hands"} already up
            {call._count.applications === 1 ? " stays" : " stay"} up — I
            don&apos;t throw away somebody&apos;s answer because the question
            moved.
          </>
        )}
      </p>

      {error === "missing" && (
        <p className="mt-6 rounded-xl border border-red-300 bg-red-50 px-5 py-4 text-base text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          I need the headline and who you&apos;re looking for.
        </p>
      )}

      <CallComposer
        brandAccountId={account.id}
        companyName={account.companyName}
        music={account.kind === "MUSIC"}
        briefs={briefs}
        existing={{
          id: call.id,
          title: call.title,
          vibe: call.vibe,
          looking: call.looking,
          format: call.format,
          deliverables: call.deliverables,
          payMinCents: call.payMinCents,
          payMaxCents: call.payMaxCents,
          budgetCents: call.budgetCents,
          postingWindow: call.postingWindow,
          spots: call.spots,
          status: call.status,
        }}
      />
    </main>
  );
}
