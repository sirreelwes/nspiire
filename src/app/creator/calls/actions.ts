"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";

/**
 * A creator answering a call.
 *
 * This runs the opposite way to BrandInterest. There, a brand asks and the
 * creator's acceptance is what opens a channel. Here the creator picked the
 * campaign out of a feed, so raising a hand IS their consent: it hands that
 * one brand their profile and their note, for that one call. It does not put
 * them on the roster, it does not hand over an email address, and it says
 * nothing to any other brand.
 */

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function raiseHand(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const callId = text(form, "callId");
  const note = text(form, "note").slice(0, 1000);
  if (!callId) redirect("/creator/calls");

  // Only a live call takes hands. Checked here rather than trusted from the
  // page, because the form posts straight to this function and a call can
  // close between the render and the tap.
  const call = await prisma.call.findFirst({
    where: {
      id: callId,
      status: "OPEN",
      OR: [{ closesAt: null }, { closesAt: { gt: new Date() } }],
    },
    select: { id: true },
  });
  if (!call) redirect("/creator/calls?error=closed");

  const existing = await prisma.callApplication.findUnique({
    where: { callId_creatorId: { callId: call.id, creatorId: creator.id } },
    select: { status: true },
  });

  if (!existing) {
    await prisma.callApplication.create({
      data: { callId: call.id, creatorId: creator.id, note: note || null },
    });
  } else if (existing.status === "RAISED" || existing.status === "WITHDRAWN") {
    // Changing your mind back, or editing what you said. A hand the brand has
    // already decided on is deliberately NOT reopened here: re-raising must
    // not overwrite somebody else's decision, in either direction.
    await prisma.callApplication.update({
      where: { callId_creatorId: { callId: call.id, creatorId: creator.id } },
      data: { note: note || null, status: "RAISED", decidedAt: null },
    });
  }

  revalidatePath("/creator");
  revalidatePath("/creator/calls");
  revalidatePath(`/creator/calls/${call.id}`);
  redirect(`/creator/calls/${call.id}?raised=1`);
}

/** Taking a hand back down, before the brand has decided. */
export async function withdrawHand(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const callId = text(form, "callId");
  if (!callId) redirect("/creator/calls");

  await prisma.callApplication.updateMany({
    where: { callId, creatorId: creator.id, status: "RAISED" },
    data: { status: "WITHDRAWN", decidedAt: new Date() },
  });

  revalidatePath("/creator");
  revalidatePath("/creator/calls");
  redirect(`/creator/calls/${callId}`);
}
