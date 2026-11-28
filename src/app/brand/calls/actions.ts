"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireBrandAccount } from "@/lib/auth/brand";
import { normalizeBand } from "@/lib/calls/match";
import type { PayByPlatform } from "@/lib/calls/band";
import { normalizeLookbookUrl } from "@/lib/calls/lookbook";
import { asAudienceMinimum, asVisibility } from "@/lib/creators/standing";
import { toCents } from "@/lib/deals/terms";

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

/**
 * $10,000,000 a campaign. Same reasoning as MAX_POST_CENTS in lib/calls/match:
 * not a view about what a campaign is worth, a bound so a brand who leans on
 * the zero key gets a big number rather than one that stops being an integer.
 */
const MAX_BUDGET_CENTS = 1_000_000_000;

/**
 * Who may raise a hand on this call — Call.requirements.
 *
 * Two boxes, both optional. An empty map is stored rather than a guess, and
 * effectiveRequirements() reads an empty map as Nspiire's house line, so a
 * brand who ignores this field gets the vetted audience and a brand who
 * clears it deliberately gets the same. The one way to open a call wider is
 * to type a smaller number, which is the honest control: there is no way to
 * accidentally publish a call to accounts nobody has looked at.
 *
 * The three numbers are read as ANY-OF by shortfalls(), never all — see
 * CallRequirements. The views box is the route a small account with real
 * reach gets in by.
 */
function requirementsFrom(form: FormData): {
  minFollowers: Record<string, number>;
  minAvgViews: number | null;
} {
  const minFollowers: Record<string, number> = {};
  const tiktok = asAudienceMinimum(text(form, "minTikTok"));
  const instagram = asAudienceMinimum(text(form, "minInstagram"));
  if (tiktok != null) minFollowers.TIKTOK = tiktok;
  if (instagram != null) minFollowers.INSTAGRAM = instagram;
  return {
    minFollowers,
    // The reach route. Null, not 0, for a blank box: zero would be a bar
    // every account on earth clears and would read on the card as if the
    // brand had asked for something.
    minAvgViews: asAudienceMinimum(text(form, "minAvgViews")),
  };
}

/**
 * What the call pays on each platform — Call.payByPlatform.
 *
 * One box per platform, flat, rather than a band each: the case this exists
 * for is "TikTok is worth more to me than Instagram", and a min and a max per
 * platform would be sixteen fields on a form most brands leave alone. The
 * call-wide band stays the answer for anything not priced here.
 *
 * A blank box writes nothing at all, which is NOT a rate of zero — a platform
 * missing from this map falls back to the band, so leaving Instagram empty on
 * a call that prices TikTok does not make an Instagram post free.
 */
function payByPlatformFrom(form: FormData): PayByPlatform {
  const out: PayByPlatform = {};
  const tiktok = normalizeBand(toCents(text(form, "rateTIKTOK")), null);
  const instagram = normalizeBand(toCents(text(form, "rateINSTAGRAM")), null);
  if (tiktok) out.TIKTOK = tiktok;
  if (instagram) out.INSTAGRAM = instagram;
  return out;
}

/** A typed figure, or null. Zero and nonsense both mean "they didn't say". */
function positive(cents: number | null, cap: number): number | null {
  if (cents == null || !Number.isFinite(cents) || cents <= 0) return null;
  return Math.min(Math.round(cents), cap);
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

  // What the brand will pay for one post. Both boxes blank is a real answer
  // — the call goes to every creator and the price gets discussed — so this
  // is never a reason to reject the form. toCents() is the same reader the
  // deal terms editor uses, so "$400", "400" and "400.00" all land the same.
  const band = normalizeBand(
    toCents(text(form, "payMin")),
    toCents(text(form, "payMax")),
  );

  // The whole campaign, where the band is one post. Nobody but this account
  // ever reads it, so it is not validated against the band: a brand is
  // allowed to set a budget that buys two posts or two hundred.
  const budgetCents = positive(toCents(text(form, "budget")), MAX_BUDGET_CENTS);

  const call = await prisma.call.create({
    data: {
      brandAccountId: account.id,
      briefId: brief?.id ?? null,
      title,
      looking,
      format: text(form, "format").slice(0, 80) || null,
      deliverables: text(form, "deliverables").slice(0, 600) || null,
      // Parsed, not sliced. This one ends up in an href, and a truncated URL
      // is a working link to the wrong page — so a string that doesn't come
      // back clean is stored as no link at all.
      lookbookUrl: normalizeLookbookUrl(text(form, "lookbookUrl")),
      requirements: requirementsFrom(form),
      // Who may see it. Anything but an explicit QUALIFIED is PUBLIC, so a
      // form that loses the field never quietly hides a call.
      visibility: asVisibility(text(form, "visibility")),
      // payRange is not written any more: the band says it, in numbers the
      // feed can act on. The column stays for the calls written before it.
      payMinCents: band?.minCents ?? null,
      payMaxCents: band?.maxCents ?? null,
      payByPlatform: payByPlatformFrom(form),
      budgetCents,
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

/**
 * Rewriting a call that is already written.
 *
 * A campaign is not a one-shot form. The headline lands badly, the window
 * moves, the band was too tight and three days produced two hands — all of
 * which are reasons to edit the call rather than close it and post a second
 * one, which would strand the creators who already raised a hand on a dead
 * row.
 *
 * What edits do NOT touch:
 *   - closesAt. The clock started when the call went out and the people
 *     looking at it were told when it ends; quietly restarting that on every
 *     save would make "closes Friday" meaningless. Closing early is its own
 *     button.
 *   - applications. Hands already up stay up, including the ones already
 *     chosen. A creator who raised a hand on a call whose terms then moved is
 *     a real risk, and it is handled where it belongs — the creator sees the
 *     current call and can withdraw — not by deleting their answer for them.
 *   - the song, on a music account. It is picked once, at writing.
 *
 * The one status change: a DECLINED call that gets rewritten goes back to
 * PENDING. Being turned down is feedback about the words, so changing the
 * words is grounds for another read. An OPEN call stays open and the edit is
 * live immediately, which is what a brand fixing a typo expects.
 */
export async function updateCall(form: FormData): Promise<void> {
  const account = await requireBrandAccount();
  const id = text(form, "callId");
  if (!id) redirect("/brand/calls");

  // Scoped on the session's account, exactly as the call page is: a call id
  // in a form field must not let anyone edit somebody else's campaign.
  const existing = await prisma.call.findFirst({
    where: { id, brandAccountId: account.id },
    select: { id: true, status: true },
  });
  if (!existing) redirect("/brand/calls");

  const title = text(form, "title").slice(0, 160);
  const looking = text(form, "looking").slice(0, 600);
  if (!title || !looking) redirect(`/brand/calls/${id}/edit?error=missing`);

  const spotsRaw = Number(text(form, "spots").replace(/[^0-9]/g, ""));
  const band = normalizeBand(
    toCents(text(form, "payMin")),
    toCents(text(form, "payMax")),
  );

  await prisma.call.update({
    where: { id: existing.id },
    data: {
      title,
      looking,
      format: text(form, "format").slice(0, 80) || null,
      deliverables: text(form, "deliverables").slice(0, 600) || null,
      lookbookUrl: normalizeLookbookUrl(text(form, "lookbookUrl")),
      requirements: requirementsFrom(form),
      // Who may see it. Anything but an explicit QUALIFIED is PUBLIC, so a
      // form that loses the field never quietly hides a call.
      visibility: asVisibility(text(form, "visibility")),
      payMinCents: band?.minCents ?? null,
      payMaxCents: band?.maxCents ?? null,
      payByPlatform: payByPlatformFrom(form),
      budgetCents: positive(toCents(text(form, "budget")), MAX_BUDGET_CENTS),
      postingWindow: text(form, "postingWindow").slice(0, 100) || null,
      vibe: text(form, "vibe").slice(0, 80) || null,
      spots:
        Number.isFinite(spotsRaw) && spotsRaw > 0
          ? Math.min(spotsRaw, 500)
          : null,
      status: existing.status === "DECLINED" ? "PENDING" : existing.status,
    },
  });

  revalidatePath("/brand/calls");
  revalidatePath(`/brand/calls/${id}`);
  revalidatePath("/creator/calls");
  revalidatePath("/calls");
  redirect(`/brand/calls/${id}?saved=1`);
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
 * "Yes, this one, at this much."
 *
 * The creator already raised their hand, so this is the second half of a
 * mutual yes and the point at which Nspiire can act. Scoped through the call's
 * owner: an application id alone proves nothing about who may decide it.
 *
 * The figure is the brand's own, typed into the box on the pick — inside the
 * band they published themselves — and it is OPTIONAL. A brand saying yes and
 * settling the fee afterwards is how most of these go, and demanding a number
 * to get past the button would put an invented one on a real deal. It is not
 * derived from the creator's rate card: the brand never sees that side of the
 * table, and quoting it here would be Nspiire negotiating against the person
 * it works for. See CallApplication.offerCents.
 *
 * Nothing stops the total going over the campaign budget. The budget is a
 * figure this company typed into an optional field about its own money, and
 * refusing a pick on the strength of it would be the wrong instinct in the
 * wrong place — the console shows the overage instead.
 */
async function decide(form: FormData, status: "CHOSEN" | "PASSED") {
  const account = await requireBrandAccount();
  const applicationId = text(form, "applicationId");
  const callId = text(form, "callId");
  if (!applicationId) redirect("/brand/calls");

  // Only on a yes. A figure attached to "not this one" would be money
  // recorded against a creator nobody hired.
  const offerCents =
    status === "CHOSEN"
      ? positive(toCents(text(form, "offer")), MAX_BUDGET_CENTS)
      : null;

  await prisma.callApplication.updateMany({
    where: {
      id: applicationId,
      status: "RAISED",
      call: { brandAccountId: account.id },
    },
    data: {
      status,
      decidedAt: new Date(),
      ...(status === "CHOSEN" ? { offerCents } : {}),
    },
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
