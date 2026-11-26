"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOperator } from "@/lib/auth/operator";

/**
 * The review gate on calls.
 *
 * A call is the one thing a company can write here that reaches every creator
 * on the platform at once, which makes it the one thing that must not go out
 * unread. Approved members publish their own; everyone else's first call lands
 * PENDING and waits here.
 */

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function publishPendingCall(form: FormData): Promise<void> {
  await requireOperator("/calls");
  const id = text(form, "callId");
  if (!id) redirect("/calls");

  const call = await prisma.call.findUnique({
    where: { id },
    select: { brandAccountId: true, closesAt: true },
  });
  if (!call) redirect("/calls");

  await prisma.call.update({
    where: { id },
    data: {
      status: "OPEN",
      // A call that sat in review for a week should not go out already
      // expiring. The window is "open for N days", and the clock starts when
      // creators can actually see it.
      closesAt:
        call.closesAt && call.closesAt.getTime() <= Date.now()
          ? new Date(Date.now() + 14 * 86_400_000)
          : call.closesAt,
    },
  });

  // Publishing a first call is also the answer to "is this a real company" —
  // the thing membership was waiting on. Approving the account here means a
  // brand does not have to come back and ask twice.
  await prisma.brandAccount.updateMany({
    where: { id: call.brandAccountId, membership: "PENDING" },
    data: { membership: "ACTIVE", decidedAt: new Date(), decidedBy: "operator" },
  });

  revalidatePath("/calls");
  revalidatePath("/brands");
  revalidatePath("/creator/calls");
  revalidatePath("/creator");
  redirect("/calls");
}

export async function declinePendingCall(form: FormData): Promise<void> {
  await requireOperator("/calls");
  const id = text(form, "callId");
  const note = text(form, "note").slice(0, 500);
  if (!id) redirect("/calls");

  await prisma.call.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "DECLINED", reviewNote: note || null },
  });

  revalidatePath("/calls");
  redirect("/calls");
}
