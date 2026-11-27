"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import { requireBrandAccount } from "@/lib/auth/brand";
import { createCustomer, fundingCheckout } from "@/lib/money/stripe";
import { dealSplit, describeFee } from "@/lib/money/funding";

/**
 * The brand's answer to a cut: yes, or here is what to change.
 *
 * Scoped through the deal's brand on every write. A submission id alone proves
 * nothing about who may decide it — the same rule chooseApplicant() follows on
 * a call. The route from an account to its deals is BrandAccount.brandId,
 * which convertHand() sets when it makes the deal; an account with no brandId
 * has no deals, so it is turned away before any query runs rather than having
 * `brandId: null` passed into a where clause.
 *
 * Only a PENDING cut can be decided. Re-deciding one would either overwrite a
 * creator's revision cycle or re-accept content that has since been replaced,
 * and the append-only version history exists precisely so neither is possible.
 */

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export async function acceptCut(form: FormData): Promise<void> {
  const account = await requireBrandAccount();
  if (!account.brandId) redirect("/brand");
  const submissionId = text(form, "submissionId");
  if (!submissionId) redirect("/brand/review");

  const updated = await prisma.submission.updateMany({
    where: {
      id: submissionId,
      status: "PENDING",
      deal: { brandId: account.brandId },
    },
    data: {
      status: "ACCEPTED",
      reviewedAt: new Date(),
      reviewedBy: account.id,
      reviewNote: null,
    },
  });
  if (updated.count === 0) redirect("/brand/review");

  revalidatePath("/brand/review");
  revalidatePath("/creator");
  revalidatePath("/creator/work");
  revalidatePath("/dashboard");
  redirect("/brand/review?accepted=1");
}

/**
 * "Not yet — change this."
 *
 * The note is required, unlike the optional note on a raised hand. A hand with
 * no words attached is still an answer; a rejection with no words is a creator
 * guessing at what to redo, which is the one thing this surface exists to
 * prevent. It is shown to them verbatim.
 */
export async function requestChanges(form: FormData): Promise<void> {
  const account = await requireBrandAccount();
  if (!account.brandId) redirect("/brand");
  const submissionId = text(form, "submissionId");
  const note = text(form, "note").slice(0, 2000);
  if (!submissionId) redirect("/brand/review");
  if (!note) redirect(`/brand/review?error=note&submission=${submissionId}`);

  const updated = await prisma.submission.updateMany({
    where: {
      id: submissionId,
      status: "PENDING",
      deal: { brandId: account.brandId },
    },
    data: {
      status: "CHANGES_REQUESTED",
      reviewNote: note,
      reviewedAt: new Date(),
      reviewedBy: account.id,
    },
  });
  if (updated.count === 0) redirect("/brand/review");

  revalidatePath("/brand/review");
  revalidatePath("/creator");
  revalidatePath("/creator/work");
  redirect("/brand/review?asked=1");
}

/**
 * Pay for a deal, before the creator makes anything.
 *
 * This is the brand's side of the bargain this product is built on: the money
 * goes to Stripe up front, the creator is cleared to work knowing it is there,
 * and it only reaches them once the post is verified. If the creator never
 * posts, or the brand rejects the work after its revision rounds, it comes
 * back — in full or less the kill fee.
 *
 * Nothing is charged here. This hands the brand a Stripe-hosted page and
 * Stripe tells us the outcome through the webhook, so no card number ever
 * reaches this origin and the funding row is only marked paid by a signed
 * message from Stripe — never by the browser coming back.
 */
export async function fundDeal(form: FormData): Promise<void> {
  const account = await requireBrandAccount();
  if (!account.brandId) redirect("/brand");

  const fundingId = text(form, "fundingId");
  if (!fundingId) redirect("/brand/review");

  // Scoped through the deal's brand, like every other write in this file: a
  // funding id on its own says nothing about who is allowed to pay it.
  const funding = await prisma.funding.findFirst({
    where: {
      id: fundingId,
      status: "AWAITING",
      deal: { brandId: account.brandId },
    },
    include: { deal: { include: { creator: { select: { name: true } } } } },
  });
  if (!funding) {
    redirect(
      `/brand/review?error=${encodeURIComponent(
        "That's not waiting on payment any more. Reload and look again.",
      )}`,
    );
  }

  let customerId = account.stripeCustomerId;
  if (!customerId) {
    try {
      customerId = await createCustomer({
        brandAccountId: account.id,
        email: account.email,
        companyName: account.companyName,
      });
    } catch (e) {
      redirect(
        `/brand/review?error=${encodeURIComponent(
          e instanceof Error ? e.message : "Couldn't open the payment page.",
        )}`,
      );
    }
    await prisma.brandAccount.update({
      where: { id: account.id },
      data: { stripeCustomerId: customerId },
    });
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;

  let url: string;
  try {
    // The snapshot on the row, not the live rate: this brand is charged the
    // fee that was fixed when the funding was opened.
    const money = dealSplit(
      funding.amountCents,
      funding.creatorFeeBps,
      funding.brandFeeBps,
    );
    const session = await fundingCheckout({
      fundingId: funding.id,
      dealId: funding.dealId,
      dealCents: money.dealCents,
      brandFeeCents: money.brandFeeCents,
      currency: funding.currency,
      customerId,
      customerEmail: account.email,
      productName: `${funding.deal.creator.name} — agreed placement`,
      feeName: `Nspiire fee (${describeFee(funding.brandFeeBps)})`,
      // Coming back here proves nothing about payment; it is where the brand
      // lands, while the webhook is what actually marks the funding paid.
      successUrl: `${origin}/brand/review?funded=1`,
      cancelUrl: `${origin}/brand/review`,
    });
    url = session.url;
  } catch (e) {
    redirect(
      `/brand/review?error=${encodeURIComponent(
        e instanceof Error ? e.message : "Couldn't open the payment page.",
      )}`,
    );
  }
  redirect(url);
}
