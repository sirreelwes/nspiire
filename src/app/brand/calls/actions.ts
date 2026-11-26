"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";

/**
 * A brand putting out a call, and choosing from the hands that go up.
 *
 * Writing a call does NOT require an approved membership. The roster is the
 * thing membership gates, and it has to be gated because it is somebody
 * else's audience data; a call is the brand's own words about its own
 * campaign, and making companies wait for approval before they can even
 * describe what they want is how you end up with no demand to show creators.
 *
 * What is gated is publication. A call goes to every creator at once, so a
 * call from an account nobody has vetted lands PENDING and waits for a human
 * — the review gate, on the one surface where a stranger can broadcast.
 */

const OPEN_FOR: Record<string, number | null> = {
  week: 7,
  fortnight: 14,
  month: 30,
  open: null,
};

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function publishCall(form: FormData): Promise<void> {
  const account = await requireBrandAccount();

  const title = text(form, "title").slice(0, 160);
  const looking = text(form, "looking").slice(0, 600);
  if (!title || !looking) redirect("/brand/calls/new?error=missing");

  // The song has to be this account's: a brief id from the form is only ever
  // looked up together with the session's account, so someone else's is
  // simply not found. Same rule as brandExpressInterest.
  const briefId = text(form, "briefId");
  const brief = briefId
    ? await prisma.soundBrief.findFirst({
        where: { id: briefId, brandAccountId: account.id },
        select: { id: true },
      })
    : null;

  const spotsRaw = Number(text(form, "spots").replace(/[^0-9]/g, ""));
  const days = OPEN_FOR[text(form, "openFor")] ?? OPEN_FOR.month;

  const call = await prisma.call.create({
    data: {
      brandAccountId: account.id,
      briefId: brief?.id ?? null,
      title,
      looking,
      format: text(form, "format").slice(0, 80) || null,
      deliverables: text(form, "deliverables").slice(0, 600) || null,
      payRange: text(form, "payRange").slice(0, 100) || null,
      postingWindow: text(form, "postingWindow").slice(0, 100) || null,
      vibe: text(form, "vibe").slice(0, 80) || null,
      spots:
        Number.isFinite(spotsRaw) && spotsRaw > 0 ? Math.min(spotsRaw, 500) : null,
      closesAt: days == null ? null : new Date(Date.now() + days * 86_400_000),
      // An approved member publishes themselves. Everyone else waits for a
      // read — once, on their first call, and after that they are a member.
      status: account.membership === "ACTIVE" ? "OPEN" : "PENDING",
    },
    select: { id: true, status: true },
  });

  revalidatePath("/brand/calls");
  revalidatePath("/creator/calls");
  revalidatePath("/calls");
  redirect(`/brand/calls/${call.id}?posted=1`);
}

/** The brand is done taking hands. Does not touch anyone already chosen. */
export async function closeCall(form: FormData): Promise<void> {
  const account = await requireBrandAccount();
  const id = text(form, "callId");
  if (!id) redirect("/brand/calls");

  await prisma.call.updateMany({
    where: { id, brandAccountId: account.id, status: "OPEN" },
    data: { status: "CLOSED" },
  });

  revalidatePath("/brand/calls");
  revalidatePath("/creator/calls");
  redirect(`/brand/calls/${id}`);
}

/**
 * "Yes, this one."
 *
 * The creator already raised their hand, so this is the second half of a
 * mutual yes and the point at which Iris can act. Scoped through the call's
 * owner: an application id alone proves nothing about who may decide it.
 */
async function decide(form: FormData, status: "CHOSEN" | "PASSED") {
  const account = await requireBrandAccount();
  const applicationId = text(form, "applicationId");
  const callId = text(form, "callId");
  if (!applicationId) redirect("/brand/calls");

  await prisma.callApplication.updateMany({
    where: {
      id: applicationId,
      status: "RAISED",
      call: { brandAccountId: account.id },
    },
    data: { status, decidedAt: new Date() },
  });

  revalidatePath(`/brand/calls/${callId}`);
  revalidatePath("/creator");
  revalidatePath("/creator/calls");
  redirect(`/brand/calls/${callId}`);
}

export async function chooseApplicant(form: FormData): Promise<void> {
  await decide(form, "CHOSEN");
}

export async function passApplicant(form: FormData): Promise<void> {
  await decide(form, "PASSED");
}
