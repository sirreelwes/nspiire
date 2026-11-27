"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCreator } from "@/lib/auth/creator";
import { termsApprovalIsCurrent } from "@/lib/deals/terms";
import { clearToWork, openFunding } from "@/lib/money/funding";
import { checkPostedUrl, type PlatformName } from "@/lib/content/posted";
import { verifyAndStore } from "@/lib/content/verify";

/**
 * The creator's half of content review: send a cut, then say where it went up.
 *
 * Every read is scoped through the session's creator id, never a deal id from
 * the form on its own — same rule as the rest of /creator. A deal id belonging
 * to somebody else is simply not found.
 */

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/** A link we can at least open. The draft can live anywhere — an unlisted
 *  upload, a Drive file, a review tool — so the shape is not checked here.
 *  Where it went LIVE is checked, by lib/content/posted.ts. */
function isWebUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Put a cut in front of the brand.
 *
 * Two gates, and both are about not working for nothing.
 *
 * First, approved and unstale terms — `termsApprovalIsCurrent`, the same check
 * transition() runs before a contract can go out. Not SIGNED, because e-sign
 * does not exist yet and gating on it would make this surface unreachable. If
 * the terms changed after the creator approved them, they approve again before
 * making anything.
 *
 * Second, FUNDED. The brand's money is at Stripe before a frame is shot. An
 * agreed price is a promise and a funded deal is a fact, and the difference
 * between them is where unpaid creative work lives.
 *
 * A cut the brand has not opened yet is edited in place. One they have
 * reviewed is never touched: a new cut is a new row at version + 1, so an
 * acceptance can never slide onto content nobody approved.
 */
export async function submitCut(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const dealId = text(form, "dealId");
  const url = text(form, "url");
  const note = text(form, "note").slice(0, 2000);
  if (!dealId) redirect("/creator/work");

  if (!isWebUrl(url)) {
    redirect(`/creator/work?error=link&deal=${dealId}`);
  }

  const deal = await prisma.deal.findFirst({
    where: { id: dealId, creatorId: creator.id },
    select: {
      id: true,
      terms: true,
      termsApprovedAt: true,
      termsApprovedFingerprint: true,
      fundings: { select: { id: true, status: true, createdAt: true } },
    },
  });
  if (!deal) redirect("/creator/work");
  if (!termsApprovalIsCurrent(deal)) {
    redirect(`/creator/work?error=terms&deal=${deal.id}`);
  }

  // The money has to be there before anything is made. This is the gate the
  // whole payment design exists to put here: the brand pays into Stripe when
  // they commit, the creator is cleared to work only once it has landed, and
  // it reaches them when the post is verified.
  //
  // The comment on this function used to say that making content before the
  // money is AGREED is working on spec. Agreed turned out not to be enough —
  // a brand that has agreed a number has not paid it, and the gap between
  // those two is exactly where unpaid work happens. So the gate is funded.
  //
  // AWAITING does not pass. A brand that has been asked for money and not
  // sent it is the most common way this goes wrong, not the rarest.
  if (!clearToWork(openFunding(deal.fundings))) {
    redirect(`/creator/work?error=unfunded&deal=${deal.id}`);
  }

  const latest = await prisma.submission.findFirst({
    where: { dealId: deal.id },
    orderBy: { version: "desc" },
    select: { id: true, version: true, status: true },
  });

  if (latest?.status === "ACCEPTED") {
    // Already a yes. Nothing to re-submit; what is owed now is the post.
    redirect(`/creator/work?error=accepted&deal=${deal.id}`);
  }

  if (latest?.status === "PENDING") {
    await prisma.submission.update({
      where: { id: latest.id },
      data: { url, note: note || null },
    });
  } else {
    try {
      await prisma.submission.create({
        data: {
          dealId: deal.id,
          version: (latest?.version ?? 0) + 1,
          url,
          note: note || null,
        },
      });
    } catch (e) {
      // Unique on [dealId, version]: a double tap, or two tabs. The other
      // write won and its cut is the live one, so this is not an error.
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }

  revalidatePath("/creator");
  revalidatePath("/creator/work");
  revalidatePath("/brand/review");
  revalidatePath(`/deals/${deal.id}`);
  redirect(`/creator/work?sent=${deal.id}`);
}

/**
 * "It's live, here it is."
 *
 * Recorded against the ACCEPTED submission rather than the deal, so what is
 * public is bound to the cut that was approved. The link is read by
 * checkPostedUrl() — which looks at the URL and nothing else. A link it cannot
 * place at all is refused, because an unopenable string in this field is worse
 * than an empty one; a profile link or an unexpected handle is recorded and
 * reported, because a creator may legitimately post from an account they never
 * connected and that is their call, not ours.
 */
export async function recordPosted(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const submissionId = text(form, "submissionId");
  const postedUrl = text(form, "postedUrl");
  if (!submissionId) redirect("/creator/work");

  const socials = await prisma.socialAccount.findMany({
    where: { creatorId: creator.id },
    select: { platform: true, handle: true },
  });
  const check = checkPostedUrl(
    postedUrl,
    socials as { platform: PlatformName; handle: string }[],
  );
  if (!check.platform) {
    redirect(`/creator/work?error=posted&submission=${submissionId}`);
  }

  // Scoped through the deal's creator, and only an accepted cut can be
  // declared live — posting something the brand has not said yes to is not a
  // state this surface puts anyone in.
  const updated = await prisma.submission.updateMany({
    where: {
      id: submissionId,
      status: "ACCEPTED",
      deal: { creatorId: creator.id },
    },
    data: { postedUrl, postedAt: new Date() },
  });
  if (updated.count === 0) redirect("/creator/work");

  // Then go and look it up on the platform. The URL is already saved, so a
  // verification that fails loses a verdict and not the creator's answer —
  // which is why this runs after the write and not inside it.
  try {
    await verifyAndStore(submissionId);
  } catch {
    // Left unverified. The page says so, and either side can re-check.
  }

  revalidatePath("/creator");
  revalidatePath("/creator/work");
  revalidatePath("/brand/review");
  revalidatePath("/dashboard");
  redirect("/creator/work?posted=1");
}

/**
 * "Look again."
 *
 * A verdict is a reading taken at a moment: a post can be checked seconds
 * after going up and not be in the API yet, a caption can be edited, and a
 * post can come down a week later. So re-checking has to be something a human
 * can ask for rather than something that happened once.
 */
export async function recheckPost(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const submissionId = text(form, "submissionId");
  if (!submissionId) redirect("/creator/work");

  // Scoped first, verified second: verifyAndStore() does no authorization.
  const mine = await prisma.submission.findFirst({
    where: { id: submissionId, deal: { creatorId: creator.id } },
    select: { id: true },
  });
  if (!mine) redirect("/creator/work");

  try {
    await verifyAndStore(mine.id);
  } catch {
    // Same as above: the page reports an unverified post rather than erroring.
  }

  revalidatePath("/creator/work");
  revalidatePath("/brand/review");
  revalidatePath("/dashboard");
  redirect("/creator/work?rechecked=1");
}
