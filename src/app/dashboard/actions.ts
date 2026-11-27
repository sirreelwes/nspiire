"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireOperator } from "@/lib/auth/operator";
import { DealTermsSchema } from "@/lib/deals/terms";
import { adviseForOpportunity, windowsFor } from "@/lib/deals/opportunityTerms";
import { verifyAndStore } from "@/lib/content/verify";
import { payLine } from "@/lib/calls/match";

/**
 * Turning a mutual yes into a deal.
 *
 * Both two-sided surfaces used to end in a status and nothing else: a chosen
 * hand on a call, an accepted interest from the roster. Both of them tell the
 * other side that Iris will come back with terms — and nothing carried that
 * out. The deal had to be typed in by hand at /deals/new by an operator with
 * no way of knowing one was owed.
 *
 * Deal creation stays operator-gated here, which is how every other deal in
 * this product is born (createDeal, approveOpportunity). This is the button
 * the dashboard queue needed, not an automation: converting on the brand's
 * click would make a brand's tap the thing that writes a creator's price, and
 * the price a call advertises and the price the advisor reaches are frequently
 * not the same number. Both go in the notes instead, and a human picks.
 */

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/** Failures come back as ?error= on the dashboard, not a 500 screen. */
function withError(message: string): never {
  redirect(`/dashboard?error=${encodeURIComponent(message)}`);
}

/**
 * The Brand row for a company that signed up as a BrandAccount.
 *
 * `Deal.brandId` points at Brand. Calls and interests hang off BrandAccount,
 * and `BrandAccount.brandId` existed in the schema without a single writer, so
 * the two halves of the same company were never connected. One upsert on the
 * company name, then the link is backfilled — so the next conversion for this
 * company resolves to the same Brand rather than making a second one, and the
 * relationship notes and sponsor signals accumulate in one place.
 */
async function brandFor(account: {
  id: string;
  brandId: string | null;
  companyName: string;
  website: string | null;
}): Promise<string> {
  if (account.brandId) return account.brandId;

  const brand = await prisma.brand.upsert({
    where: { name: account.companyName },
    // Don't clobber anything Scout already learned about this brand.
    update: { website: account.website || undefined },
    create: { name: account.companyName, website: account.website || null },
  });
  await prisma.brandAccount.update({
    where: { id: account.id },
    data: { brandId: brand.id },
  });
  return brand.id;
}

/**
 * Opening terms for a deal that was never an Opportunity.
 *
 * The same advisor call the creator's own page and approveOpportunity use, so
 * one price follows a creator through the product instead of two code paths
 * reaching different figures.
 *
 * `provenance` goes FIRST in the notes, ahead of the advisor's reasoning, and
 * that ordering is load-bearing: the creator's deal card shows "same as I
 * showed you before you approved the outreach" only when notes begin with the
 * advisor's own line. A call-derived deal was never shown to the creator at
 * any price, so it must not claim it was.
 */
async function openingTerms(
  creator: {
    niche: string | null;
    rateCard: unknown;
    guardrails: unknown;
    socials: { platform: string; followerCount: number | null; metrics: unknown }[];
  },
  input: { format: string; deliverables: string; provenance: string[] },
) {
  const advice = await adviseForOpportunity(prisma, {
    creator,
    social: creator.socials[0] ?? null,
    format: input.format,
  });
  const windows = windowsFor(creator.guardrails);

  return DealTermsSchema.parse({
    format: input.format,
    amountCents: advice.amountCents,
    usageDays: windows.usageDays,
    exclusivityDays: windows.exclusivityDays,
    deliverables: input.deliverables,
    notes: [
      ...input.provenance,
      `Proposed by the terms advisor (${advice.basis}).`,
      ...advice.reasoning,
    ].join(" "),
  });
}

/**
 * A brand chose this creator for its call. Make the deal that was promised.
 *
 * The deal and the link are written together: a deal created without the link
 * would show up in the queue again on the next load and be created twice.
 */
export async function convertHand(form: FormData): Promise<void> {
  await requireOperator();
  const id = text(form, "applicationId");
  if (!id) withError("Missing application.");

  const hand = await prisma.callApplication.findUnique({
    where: { id },
    include: {
      creator: { include: { socials: true } },
      call: { include: { brandAccount: true, brief: true } },
    },
  });
  if (!hand) withError("No such hand.");
  // Already done, by someone else or in another tab. Not an error — show them
  // the deal they were trying to make.
  if (hand.dealId) redirect(`/deals/${hand.dealId}`);
  if (hand.status !== "CHOSEN") {
    withError("That hand hasn't been chosen by the brand yet.");
  }

  const brandId = await brandFor(hand.call.brandAccount);

  // A sound placement is a format the advisor can price; a call with no format
  // set leaves it blank rather than inventing one off the rate card.
  const format =
    hand.call.format?.trim() || (hand.call.brief ? "Sound placement" : "");

  const provenance = [
    `From ${hand.call.brandAccount.companyName}'s call “${hand.call.title}”.`,
  ];
  // The band, in the brand's own numbers, so the operator setting terms can
  // see what the creator was answering. Still just a note: the advisor's
  // figure and the band are frequently not the same number, and which one
  // wins is a human's call.
  const advertised = payLine(hand.call);
  if (advertised) {
    provenance.push(`They advertised ${advertised}.`);
  }
  if (hand.call.brief) {
    provenance.push(`${hand.call.brief.artistName}'s song.`);
  }
  if (hand.note) provenance.push(`The creator said: “${hand.note}”`);

  const terms = await openingTerms(hand.creator, {
    format,
    deliverables: hand.call.deliverables?.trim() || "",
    provenance,
  });

  const deal = await prisma.$transaction(async (tx) => {
    const created = await tx.deal.create({
      data: { creatorId: hand.creatorId, brandId, terms },
    });
    await tx.callApplication.update({
      where: { id: hand.id },
      data: { dealId: created.id },
    });
    return created;
  });

  revalidatePath("/dashboard");
  revalidatePath("/deals");
  revalidatePath("/creator");
  revalidatePath(`/brand/calls/${hand.callId}`);
  redirect(`/deals/${deal.id}`);
}

/**
 * A creator accepted a brand that found them on the roster. Make the deal.
 *
 * Unlike a call there is no format and no advertised money here — the brand
 * asked, the creator said yes, and what the work actually is has not been
 * agreed. So the format is left blank and the advisor returns no figure, which
 * is honest: the terms get filled in as the conversation happens, exactly as
 * /deals/new says.
 */
export async function convertInterest(form: FormData): Promise<void> {
  await requireOperator();
  const id = text(form, "interestId");
  if (!id) withError("Missing interest.");

  const interest = await prisma.brandInterest.findUnique({
    where: { id },
    include: {
      creator: { include: { socials: true } },
      brandAccount: true,
      brief: true,
    },
  });
  if (!interest) withError("No such interest.");
  if (interest.dealId) redirect(`/deals/${interest.dealId}`);
  if (interest.status !== "ACCEPTED") {
    withError("That creator hasn't accepted this brand.");
  }

  const brandId = await brandFor(interest.brandAccount);
  const format = interest.brief ? "Sound placement" : "";

  const provenance = [
    `${interest.creator.name} accepted ${interest.brandAccount.companyName} from the roster.`,
  ];
  if (interest.brief) {
    provenance.push(`About ${interest.brief.artistName}'s song.`);
  }
  if (interest.note) provenance.push(`The brand said: “${interest.note}”`);

  const terms = await openingTerms(interest.creator, {
    format,
    deliverables: "",
    provenance,
  });

  const deal = await prisma.$transaction(async (tx) => {
    const created = await tx.deal.create({
      data: { creatorId: interest.creatorId, brandId, terms },
    });
    await tx.brandInterest.update({
      where: { id: interest.id },
      data: { dealId: created.id },
    });
    return created;
  });

  revalidatePath("/dashboard");
  revalidatePath("/deals");
  revalidatePath("/creator");
  revalidatePath("/brand/roster");
  redirect(`/deals/${deal.id}`);
}

/**
 * Look the post up again, from the console.
 *
 * The operator is the one who decides to invoice, so the person acting on a
 * verdict should be able to take a fresh one rather than read a reading from
 * last week. Nothing here decides anything: it writes a verdict and the deal
 * still moves by hand through transition().
 */
export async function recheckPostedSubmission(form: FormData): Promise<void> {
  await requireOperator();
  const submissionId = text(form, "submissionId");
  if (!submissionId) withError("Missing submission.");

  try {
    const verdict = await verifyAndStore(submissionId);
    if (!verdict) withError("That submission has no posted link to check.");
  } catch (e) {
    // Surfaced rather than swallowed: an operator who pressed the button is
    // owed the reason, unlike the creator's post-it-and-move-on path.
    withError(e instanceof Error ? e.message : "Couldn't check that post.");
  }

  revalidatePath("/dashboard");
  revalidatePath("/creator/work");
  revalidatePath("/brand/review");
  redirect("/dashboard");
}
