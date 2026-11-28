"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { agreedIn } from "@/lib/legal/agreed";
import { recordAcceptance, hasAccepted } from "@/lib/legal/record";
import type { PublishedDocument } from "@/lib/legal/documents";
import { parseTerms, termsFingerprint, toCents } from "@/lib/deals/terms";
import { parseGuardrails } from "@/lib/deals/guardrails";
import { accountLink, createConnectedAccount, readAccount } from "@/lib/money/stripe";
import { runPitch } from "@/lib/agents/pitch";
import { formatCount, formatRate, parseMetrics } from "@/lib/creators/metrics";
import { requireCreator } from "@/lib/auth/creator";
import {
  CREATOR_COOKIE,
  hashPassword,
  issueCreatorSession,
  verifyPassword,
} from "@/lib/auth/creator";
import { checkSignupGate, recordSignup } from "@/lib/signup/gate";
import type { Platform } from "@prisma/client";

/**
 * Creator sign-in, activation and sign-out.
 *
 * As with the operator login, there is no rate limiting: an in-memory counter
 * is per-instance on serverless and would be theatre. Unlike the operator
 * password, though, creators choose their own — so the minimum length below is
 * the only floor there is.
 */

const MIN_PASSWORD = 12;

function text(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

async function setSession(creatorId: string) {
  const { value, maxAge } = issueCreatorSession(creatorId);
  (await cookies()).set(CREATOR_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  });
}

const PLATFORMS = [
  "TIKTOK",
  "INSTAGRAM",
  "YOUTUBE",
  "X",
  "TWITCH",
  "SNAPCHAT",
  "FACEBOOK",
  "OTHER",
] as const;

/**
 * A creator applying for themselves — the front door that used to not exist.
 *
 * Before this, the only way onto the roster was an operator typing a creator
 * in and mailing them a token by hand. That is a fine way to bring on the
 * first ten and a wall in front of the eleventh, and the marketing page now
 * tells a stranger to register, so the register has to be real.
 *
 * It does NOT let anyone in. The account is created PENDING and lands on
 * /creator/pending; an operator rules on it at /creators, exactly as they do
 * on a brand at /brands. The gate on this product is membership, not
 * registration — same sentence as the brand side, and now the same mechanism.
 *
 * What it asks for is the minimum an operator needs to make that judgement:
 * who they are, where to reach them, and the account to go and look at. It
 * deliberately does not ask what they make or what they charge. Those are the
 * first-run setup, which is the creator's second step and only worth their
 * time once they are in — and asking for a rate here would also fill
 * creator.niche, which is half of what makes the setup form appear at all.
 */
export async function creatorApply(form: FormData): Promise<void> {
  // First, before anything a person could fumble: a bot must not reach a
  // uniqueness query, and a real creator who mistypes their password must not
  // spend one of their three attempts on it. Same order as brandApply().
  const gate = await checkSignupGate(form);
  if (gate !== "ok") redirect(`/creator/apply?error=${gate}`);

  const name = text(form, "name").slice(0, 200);
  const email = text(form, "email").toLowerCase();
  const handle = text(form, "handle").replace(/^@+/, "").slice(0, 100);
  const rawPlatform = text(form, "platform").toUpperCase();
  const platform = (
    PLATFORMS.includes(rawPlatform as (typeof PLATFORMS)[number])
      ? rawPlatform
      : "TIKTOK"
  ) as Platform;
  const followers = Number(text(form, "followerCount").replace(/[^0-9]/g, ""));
  const password = form.get("password");

  if (!name || !handle) redirect("/creator/apply?error=missing");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    redirect("/creator/apply?error=email");
  }
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    redirect("/creator/apply?error=short");
  }
  if (await prisma.creator.findUnique({ where: { email } })) {
    redirect("/creator/apply?error=exists");
  }
  // Refused only when somebody has PROVEN this account — not merely claimed
  // it.
  //
  // This check used to be a findUnique on [platform, handle], which turned the
  // first person to type a handle into its owner: an impostor who registered
  // @bigname held it for good, and the real creator was told their own account
  // was already on Nspiire. The claim is worth nothing until the platform
  // confirms it (see lib/tiktok/identity.ts), so a claim must not be able to
  // lock anybody out. Two people may apply with the same handle; only one of
  // them can connect the account, and that is who gets it.
  //
  // Case-insensitively, and matched against verifiedHandle rather than handle,
  // because what makes a row authoritative is what the platform said — the
  // same pair accountIsProven() compares.
  const provenElsewhere = await prisma.socialAccount.findFirst({
    where: {
      platform,
      verifiedAt: { not: null },
      verifiedHandle: { equals: handle, mode: "insensitive" },
      handle: { equals: handle, mode: "insensitive" },
    },
    select: { id: true },
  });
  if (provenElsewhere) redirect("/creator/apply?error=handle");

  const creator = await prisma.creator.create({
    data: {
      name,
      email,
      passwordHash: hashPassword(password),
      // PENDING by default — applying is not joining.
      appliedAt: new Date(),
      socials: {
        create: {
          platform,
          handle,
          // Nothing is refused over this number — it decides what Nspiire
          // costs them (see lib/creators/standing.ts), not whether they may
          // apply. Zero and nonsense are stored as null rather than as 0: "I
          // didn't say" and "I have none" are different answers, and a 0
          // would read as a real figure on every surface that prints it.
          followerCount:
            Number.isFinite(followers) && followers > 0
              ? Math.min(followers, 1_000_000_000)
              : null,
        },
      },
    },
  });

  // Counted toward the hour, so the ceiling caps sign-ups and not only the
  // attempts that were already refused.
  await recordSignup();

  await setSession(creator.id);
  revalidatePath("/creators");
  redirect("/creator/pending");
}

export async function creatorSignIn(form: FormData): Promise<void> {
  const email = text(form, "email").toLowerCase();
  const password = form.get("password");

  const creator = email
    ? await prisma.creator.findUnique({ where: { email } })
    : null;

  // One message for "no such account", "not activated" and "wrong password".
  // Distinguishing them tells an attacker which emails are real.
  if (
    !creator ||
    typeof password !== "string" ||
    !verifyPassword(password, creator.passwordHash)
  ) {
    redirect("/creator/login?error=denied");
  }

  await prisma.creator.update({
    where: { id: creator.id },
    data: { lastLoginAt: new Date() },
  });
  await setSession(creator.id);
  redirect("/creator");
}

/**
 * What a creator agrees to when they accept an invite.
 *
 * Both, together, in one tick that names both and links both — they are "the
 * rules" and nobody reads them as separable. Anything the law wants consented
 * to on its own does NOT belong in this list: the membership auto-renewal and
 * the payment-agency appointment each get their own box at their own moment.
 */
const SIGNUP_DOCUMENTS: PublishedDocument[] = ["CREATOR_TERMS", "PRIVACY_POLICY"];

export async function setCreatorPassword(form: FormData): Promise<void> {
  const token = text(form, "token");
  const password = form.get("password");
  const confirm = form.get("confirm");
  const back = `/creator/set-password?token=${encodeURIComponent(token)}`;

  // Checked before the password, because an invite accepted without a record
  // of what was agreed is an account the terms do not bind — and that is the
  // one thing this gate exists to prevent. See lib/legal/documents.ts.
  const agreed = agreedIn(form, SIGNUP_DOCUMENTS);
  if (agreed.length !== SIGNUP_DOCUMENTS.length) {
    redirect(`${back}&error=terms`);
  }

  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    redirect(`${back}&error=short`);
  }
  if (password !== confirm) {
    redirect(`${back}&error=mismatch`);
  }

  const creator = token
    ? await prisma.creator.findUnique({ where: { inviteToken: token } })
    : null;
  if (
    !creator ||
    !creator.inviteTokenExpiresAt ||
    creator.inviteTokenExpiresAt.getTime() <= Date.now()
  ) {
    redirect(`${back}&error=invalid`);
  }

  // Single use: the token is cleared in the same write that sets the password,
  // so a forwarded link is inert the moment it has been used once.
  await prisma.creator.update({
    where: { id: creator.id },
    data: {
      passwordHash: hashPassword(password),
      inviteToken: null,
      inviteTokenExpiresAt: null,
      lastLoginAt: new Date(),
    },
  });

  // After the row is updated, so the acceptance points at a live creator, and
  // before the session, so nobody is ever signed in without a record of what
  // they agreed to.
  await recordAcceptance({
    documents: agreed,
    signer: { creatorId: creator.id },
    gate: "creator:set-password",
  });

  await setSession(creator.id);
  redirect("/creator");
}

export async function creatorSignOut(): Promise<void> {
  (await cookies()).delete(CREATOR_COOKIE);
  redirect("/");
}

/* ------------------------------------------------- reviewing the shortlist */

/**
 * The creator's decision on a brand their agent found.
 *
 * This is the outreach gate made real. The schema always had QUALIFIED
 * ("human-approved for outreach") but nothing set it — the operator's approve
 * jumped SOURCED straight to CONVERTED and created a deal, so a brand could be
 * pitched without the creator having seen it. Now only the creator moves an
 * opportunity out of SOURCED, and approveOpportunity refuses anything that is
 * not QUALIFIED.
 *
 * Scoped with updateMany and creatorId from the SESSION, never from the form:
 * a mismatched id updates zero rows rather than someone else's shortlist.
 */
/**
 * Draft the actual email, so the creator approves WORDS rather than a status.
 *
 * Generated on demand — at four brands a run most get declined, and a model
 * call per brand up front is spend on messages nobody sends. The opportunity
 * stays SOURCED: drafting is not deciding.
 */
export async function creatorPreviewOutreach(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const opportunityId = text(form, "opportunityId");
  if (!opportunityId) redirect("/creator");

  const opp = await prisma.opportunity.findFirst({
    where: { id: opportunityId, creatorId: creator.id, status: "SOURCED" },
    include: { brand: true },
  });
  if (!opp) redirect("/creator");

  const social = await prisma.socialAccount.findFirst({
    where: { creatorId: creator.id },
  });
  const metrics = parseMetrics(social?.metrics);
  // Pitch quotes from this line and is told never to invent a number, so the
  // only figures that can reach a brand are ones we actually measured.
  const stats = [
    `${formatCount(social?.followerCount ?? metrics.followerCount)} followers on ${social?.platform ?? "TikTok"}`,
    metrics.avgViews != null
      ? `${formatCount(metrics.avgViews)} average views over ${metrics.sampleSize} recent posts`
      : null,
    metrics.engagementRateByViews != null
      ? `${formatRate(metrics.engagementRateByViews)} engagement per view`
      : null,
  ]
    .filter(Boolean)
    .join(", ");

  const result = await runPitch({
    creator: {
      name: creator.name,
      niche: creator.niche ?? "",
      stats,
      voiceProfile: (creator.voiceProfile ?? {}) as Record<string, unknown>,
    },
    brand: {
      name: opp.brand.name,
      category: opp.brand.category,
      rationale: opp.rationale ?? "",
    },
    format: opp.suggestedFormat ?? "",
  });

  if (result.escalation) redirect("/creator?error=draft");

  await prisma.opportunity.update({
    where: { id: opp.id },
    data: {
      draftSubject: result.output.subject,
      draftBody: result.output.body,
      draftGeneratedAt: new Date(),
      draftApprovedAt: null,
    },
  });

  revalidatePath("/creator");
  redirect("/creator");
}

/**
 * "Yes, send this." Approves the MESSAGE, not merely the brand.
 *
 * The subject and body come back from the form, so any edit the creator made
 * is what gets stored and what would be sent — approving a draft they then
 * changed would be the same rubber stamp this replaced.
 */
export async function creatorApproveOutreach(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const opportunityId = text(form, "opportunityId");
  const subject = text(form, "subject").slice(0, 300);
  const body = text(form, "body").slice(0, 20000);
  if (!opportunityId) redirect("/creator");

  // A draft must already exist: approving outreach with no message is exactly
  // the rubber stamp this flow replaced.
  const opp = await prisma.opportunity.findFirst({
    where: { id: opportunityId, creatorId: creator.id, status: "SOURCED" },
    select: { id: true, draftBody: true },
  });
  if (!opp || !opp.draftBody) redirect("/creator?error=nodraft");
  if (!subject || !body) redirect("/creator?error=empty");

  await prisma.opportunity.update({
    where: { id: opp.id },
    data: {
      status: "QUALIFIED",
      draftSubject: subject,
      draftBody: body,
      draftApprovedAt: new Date(),
    },
  });

  revalidatePath("/creator");
  revalidatePath(`/creators/${creator.id}`);
  redirect("/creator");
}

/**
 * "No, don't." The brand is named back to them on the way out, so a card
 * disappearing is a decision the creator made rather than something that
 * happened to them. The name comes from the row, not the form.
 */
export async function creatorDeclineOutreach(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const opportunityId = text(form, "opportunityId");
  if (!opportunityId) redirect("/creator");

  const opp = await prisma.opportunity.findFirst({
    where: { id: opportunityId, creatorId: creator.id, status: "SOURCED" },
    select: { id: true, brand: { select: { name: true } } },
  });
  if (!opp) redirect("/creator");

  await prisma.opportunity.update({
    where: { id: opp.id },
    data: { status: "REJECTED" },
  });

  revalidatePath("/creator");
  revalidatePath(`/creators/${creator.id}`);
  const skipped = opp.brand.name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  redirect(`/creator?skipped=${encodeURIComponent(skipped)}`);
}

/* ------------------------------------------------ approving the deal terms */

/**
 * The creator's decision on what a brand is actually paying them.
 *
 * Approval stores a fingerprint of the terms as approved, not a boolean. If the
 * money, format, usage window, exclusivity or deliverables change afterwards,
 * the fingerprint no longer matches and transition() refuses to send a
 * contract until the creator has looked again. An approval means "I agreed to
 * THESE terms", not "I trust this deal forever".
 */
export async function creatorApproveTerms(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const dealId = text(form, "dealId");
  if (!dealId) redirect("/creator");

  // Scoped read: a deal id from the form is only ever looked up together with
  // the session's creator id, so another creator's deal simply is not found.
  const deal = await prisma.deal.findFirst({
    where: { id: dealId, creatorId: creator.id },
    select: { id: true, terms: true },
  });
  if (!deal) redirect("/creator");

  await prisma.deal.update({
    where: { id: deal.id },
    data: {
      termsApprovedAt: new Date(),
      termsApprovedFingerprint: termsFingerprint(parseTerms(deal.terms)),
      creatorTermsNote: null,
    },
  });

  revalidatePath("/creator");
  revalidatePath(`/deals/${deal.id}`);
  redirect("/creator");
}

/** "Not at this price" — clears any approval and records why. */
export async function creatorRequestTermsChanges(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const dealId = text(form, "dealId");
  const note = text(form, "note").slice(0, 1000);
  if (!dealId) redirect("/creator");

  const updated = await prisma.deal.updateMany({
    where: { id: dealId, creatorId: creator.id },
    data: {
      termsApprovedAt: null,
      termsApprovedFingerprint: null,
      creatorTermsNote: note || "Asked for changes.",
    },
  });
  if (updated.count === 0) redirect("/creator");

  revalidatePath("/creator");
  revalidatePath(`/deals/${dealId}`);
  redirect("/creator");
}

/* ------------------------------------------------- completing the profile */

/**
 * A creator fills in their own niche, numbers and rates.
 *
 * Invites carry only a name and an email, so this is what turns an empty
 * account into one Scout and the terms advisor can work with: Scout needs the
 * niche, the follower count and the offered formats; the advisor needs the rate
 * card and the floor.
 *
 * The creator entering these rather than the operator is the point — the
 * operator would be filling in someone else's business from memory.
 */
export async function completeCreatorProfile(form: FormData): Promise<void> {
  const creator = await requireCreator();

  const niche = text(form, "niche");
  const handle = text(form, "handle").replace(/^@/, "");
  const followers = Number(text(form, "followerCount").replace(/[^0-9]/g, ""));
  const format = text(form, "format");
  const rate = Number(text(form, "rate").replace(/[^0-9.]/g, ""));
  const floor = Number(text(form, "floor").replace(/[^0-9.]/g, ""));
  const maxUsageDays = Number(text(form, "maxUsageDays").replace(/[^0-9]/g, ""));
  const maxExclusivityDays = Number(
    text(form, "maxExclusivityDays").replace(/[^0-9]/g, ""),
  );
  const doNotWorkWith = text(form, "doNotWorkWith")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  if (!niche || !handle || !Number.isFinite(followers) || followers <= 0) {
    redirect("/creator?error=missing");
  }
  if (!format || !Number.isFinite(rate) || rate <= 0) {
    redirect("/creator?error=rate");
  }

  const rateCents = Math.round(rate * 100);
  // A floor above the asking rate would make every deal fail its own
  // guardrail, so an unset or nonsensical floor becomes half the rate.
  const floorCents =
    Number.isFinite(floor) && floor > 0 && floor * 100 <= rateCents
      ? Math.round(floor * 100)
      : Math.round(rateCents / 2);

  await prisma.creator.update({
    where: { id: creator.id },
    data: {
      niche,
      rateCard: { [format]: rateCents },
      guardrails: {
        offeredFormats: [format],
        floorRatesCents: { [format]: floorCents },
        maxUsageDays: Number.isFinite(maxUsageDays) ? maxUsageDays : 30,
        maxExclusivityDays: Number.isFinite(maxExclusivityDays)
          ? maxExclusivityDays
          : 0,
        doNotWorkWith,
      },
    },
  });

  // One TikTok account. Connecting TikTok later replaces the follower count
  // with synced numbers; this is the hand-entered starting point.
  const existing = await prisma.socialAccount.findFirst({
    where: { creatorId: creator.id, platform: "TIKTOK" },
  });
  if (existing) {
    await prisma.socialAccount.update({
      where: { id: existing.id },
      data: { handle, followerCount: followers },
    });
  } else {
    await prisma.socialAccount.create({
      data: { creatorId: creator.id, platform: "TIKTOK", handle, followerCount: followers },
    });
  }

  revalidatePath("/creator");
  revalidatePath(`/creators/${creator.id}`);
  redirect("/creator");
}

/* ------------------------------------------------ brands who asked for you */

/**
 * The creator's half of the handshake.
 *
 * A brand expressing interest reaches nothing until this runs — no thread, no
 * contact details, no message. Accepting is what opens a channel, and the
 * creator can decline without the brand learning anything beyond that.
 *
 * Scoped with updateMany on the SESSION's creator id, so a tampered id updates
 * zero rows rather than answering on somebody else's behalf.
 */
async function answerInterest(form: FormData, status: "ACCEPTED" | "DECLINED") {
  const creator = await requireCreator();
  const interestId = text(form, "interestId");
  if (!interestId) redirect("/creator");

  await prisma.brandInterest.updateMany({
    where: { id: interestId, creatorId: creator.id, status: "SENT" },
    data: { status, decidedAt: new Date() },
  });

  revalidatePath("/creator");
  revalidatePath("/brand/roster");
  redirect("/creator");
}

export async function creatorAcceptBrand(form: FormData): Promise<void> {
  await answerInterest(form, "ACCEPTED");
}

export async function creatorDeclineBrand(form: FormData): Promise<void> {
  await answerInterest(form, "DECLINED");
}

/* -------------------------------------------------- being found by brands */

/**
 * The creator's consent to appearing on the roster brands browse.
 *
 * Off until they turn it on. Nobody is listed by default and nobody was listed
 * retroactively — the column defaults to false precisely so the creators who
 * existed before it did were not silently published to paying brands.
 *
 * Turning it off stops new brands finding them. It does not withdraw
 * conversations already accepted: those were separately consented to, and
 * yanking them would break a commitment the creator made.
 */
export async function setRosterListing(form: FormData): Promise<void> {
  const creator = await requireCreator();
  const listed = form.get("listed") === "on";

  await prisma.creator.update({
    where: { id: creator.id },
    data: { listedOnRoster: listed },
  });

  revalidatePath("/creator");
  revalidatePath("/brand/roster");
  revalidatePath("/dashboard");
  redirect("/creator");
}

/**
 * Changing what you'll take.
 *
 * The floor was a box on the welcome form and then nowhere — typed once,
 * before the creator had seen a single brand, and permanent. That was survivable
 * while the floor only bound the Negotiator. It stopped being survivable when
 * the calls feed started using it: the floor now decides which brands a
 * creator is ever shown, so a creator who cannot change it is stuck behind a
 * number they guessed in their first minute here.
 *
 * Formats are the ones already on the card. Adding and removing formats is a
 * bigger surface and a different decision; this is the rate and the walk-away,
 * which is the pair that moves.
 */
export async function updateRates(form: FormData): Promise<void> {
  const creator = await requireCreator();

  const card = (creator.rateCard ?? {}) as Record<string, unknown>;
  const g = parseGuardrails(creator.guardrails);

  const rateCard: Record<string, number> = {};
  const floorRatesCents: Record<string, number> = {};

  for (const format of Object.keys(card)) {
    const current = typeof card[format] === "number" ? (card[format] as number) : 0;
    const rate = toCents(text(form, `rate:${format}`)) ?? current;
    // Same clamp as the welcome form, and for the same reason: a floor above
    // the asking rate would make every deal fail the creator's own guardrail.
    // Unlike the welcome form this keeps what they had rather than halving the
    // rate, because somebody editing a floor has already thought about it.
    const asked = toCents(text(form, `floor:${format}`));
    const kept = g.floorRatesCents[format];
    const floor =
      asked != null && asked > 0 && asked <= rate
        ? asked
        : typeof kept === "number" && kept > 0 && kept <= rate
          ? kept
          : rate;

    if (rate > 0) {
      rateCard[format] = rate;
      floorRatesCents[format] = floor;
    }
  }

  // Nothing parseable means nothing is written. A creator who clears every box
  // has not asked to work for free.
  if (Object.keys(rateCard).length === 0) redirect("/creator?error=rate");

  await prisma.creator.update({
    where: { id: creator.id },
    data: {
      rateCard,
      guardrails: { ...g, floorRatesCents, offeredFormats: Object.keys(rateCard) },
    },
  });

  // The floor is what the calls feed matches on, so both call surfaces have to
  // be re-read after this — otherwise the creator changes their number and the
  // feed keeps showing them yesterday's set.
  revalidatePath("/creator");
  revalidatePath("/creator/calls");
  revalidatePath("/dashboard");
  redirect("/creator?rates=1");
}

/**
 * This deployment's own origin, for the URLs Stripe sends people back to.
 *
 * Read off the request rather than an env var so it is right in dev, in a
 * preview deployment and in production without three different settings. The
 * forwarded headers are what a proxy in front of Next sets.
 */
async function currentOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Set up getting paid.
 *
 * Sends the creator to Stripe, which collects their identity and bank details
 * and holds them. Nspiire stores a reference to an account that belongs to the
 * creator and never sees a bank number — that is not a convenience, it is why
 * this product can pay people without being a licensed money transmitter.
 *
 * The account is created with an idempotency key of the creator's own id, so
 * if the write below fails and they press the button again, Stripe hands back
 * the same account rather than opening a second one in their name.
 */
/**
 * Appointing Nspiire to receive a brand's payment — asked for on its own, at
 * the moment it becomes operative, and separately from the terms as a whole.
 * See src/app/creator/payout-setup/page.tsx for why that separation matters.
 */
const PAYOUT_DOCUMENTS: PublishedDocument[] = ["PAYMENT_AGENCY"];

export async function startPayoutSetup(form?: FormData): Promise<void> {
  const creator = await requireCreator();

  // The appointment comes first, and it is enforced HERE rather than on the
  // page that collects it — a check that lives in the form can be walked
  // around by posting to the action. /creator/payout-setup only gathers what
  // this line requires.
  //
  // The button on /creator carries no box, so it arrives with nothing agreed
  // and lands on that page. A creator who has already appointed us is not
  // asked twice.
  const appointed = form ? agreedIn(form, PAYOUT_DOCUMENTS) : [];
  if (appointed.length === PAYOUT_DOCUMENTS.length) {
    await recordAcceptance({
      documents: appointed,
      signer: { creatorId: creator.id },
      gate: "creator:payout-setup",
    });
  } else if (!(await hasAccepted({ creatorId: creator.id }, "PAYMENT_AGENCY"))) {
    redirect("/creator/payout-setup");
  }

  let accountId = creator.stripeAccountId;
  if (!accountId) {
    try {
      accountId = await createConnectedAccount({
        creatorId: creator.id,
        email: creator.email,
      });
    } catch (e) {
      redirect(
        `/creator?error=${encodeURIComponent(
          e instanceof Error ? e.message : "Couldn't start payout setup.",
        )}`,
      );
    }
    await prisma.creator.update({
      where: { id: creator.id },
      data: { stripeAccountId: accountId },
    });
  }

  const origin = await currentOrigin();
  let url: string;
  try {
    url = await accountLink({
      accountId,
      // Stripe uses refresh_url when its own link has expired, so it has to
      // come back here rather than to a dead end.
      refreshUrl: `${origin}/creator`,
      returnUrl: `${origin}/creator?payout=back`,
    });
  } catch (e) {
    redirect(
      `/creator?error=${encodeURIComponent(
        e instanceof Error ? e.message : "Couldn't open payout setup.",
      )}`,
    );
  }
  redirect(url);
}

/**
 * Ask Stripe whether this account can receive money yet.
 *
 * Never inferred from the account existing: Express onboarding can sit
 * half-finished for weeks, and finding that out at release time means a
 * creator watching their payout fail on the day they were expecting it.
 */
export async function refreshPayoutStatus(): Promise<void> {
  const creator = await requireCreator();
  if (!creator.stripeAccountId) redirect("/creator");

  let ready = false;
  try {
    ready = (await readAccount(creator.stripeAccountId)).payoutsEnabled;
  } catch (e) {
    redirect(
      `/creator?error=${encodeURIComponent(
        e instanceof Error ? e.message : "Couldn't check with Stripe.",
      )}`,
    );
  }

  await prisma.creator.update({
    where: { id: creator.id },
    data: { payoutsEnabled: ready },
  });
  revalidatePath("/creator");
  revalidatePath("/creator/work");
  redirect(`/creator?payout=${ready ? "ready" : "waiting"}`);
}
