import { prisma } from "@/lib/prisma";
import { deriveMetrics } from "@/lib/creators/metrics";
import { accountIsProven, handleFromProfileLink } from "@/lib/tiktok/identity";
import { normalizeHandle } from "@/lib/content/posted";
import {
  TikTokError,
  fetchRecentPosts,
  fetchUser,
  refreshTokens,
  tiktokConfig,
} from "@/lib/tiktok/client";

/** How many recent posts to average over. TikTok pages at 20; two pages is
 *  enough to smooth out one viral outlier without reaching back months. */
const SAMPLE_SIZE = 40;

/** Refresh a little before expiry rather than after a 401. */
const REFRESH_SKEW_MS = 5 * 60 * 1000;

export interface SyncResult {
  handle: string;
  followerCount: number | null;
  sampleSize: number;
  engagementRateByFollowers: number | null;
}

/**
 * Return a usable access token for the account, refreshing first if it is
 * expired or close to it. A refresh can return a NEW refresh token, so the
 * stored one is always replaced with whatever comes back.
 */
export async function freshAccessToken(accountId: string): Promise<string> {
  const cfg = tiktokConfig();
  if (!cfg) throw new TikTokError("TikTok is not configured on this environment");

  const account = await prisma.socialAccount.findUniqueOrThrow({
    where: { id: accountId },
    select: { accessToken: true, refreshToken: true, tokenExpiresAt: true },
  });
  if (!account.refreshToken) {
    throw new TikTokError("That account isn't connected to TikTok yet");
  }

  const stillValid =
    account.accessToken &&
    account.tokenExpiresAt &&
    account.tokenExpiresAt.getTime() - REFRESH_SKEW_MS > Date.now();
  if (stillValid) return account.accessToken as string;

  const tokens = await refreshTokens(cfg, account.refreshToken);
  await prisma.socialAccount.update({
    where: { id: accountId },
    data: {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      tokenExpiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
    },
  });
  return tokens.accessToken;
}

/**
 * The proof columns to write, from a profile the platform has just handed us.
 *
 * Empty when there is no readable @username. The scope can be refused and the
 * field can come back blank, and in that case the row keeps whatever it proved
 * before rather than being quietly un-proven by an absence.
 *
 * When the link IS readable it is written every time, including when it
 * contradicts what the row claims. That is the point. A creator who renames
 * their account stays proven, because possession is anchored on open_id and
 * the name is simply whatever it is now; an impostor's connection records the
 * account that actually authorized, which accountIsProven() then declines to
 * count. These columns are a fact about the platform, not a verdict about the
 * person — the verdict lives in lib/tiktok/identity.ts, where it can be read.
 */
function proofFrom(user: { profileDeepLink?: string }) {
  const handle = handleFromProfileLink(user.profileDeepLink);
  return handle ? { verifiedHandle: handle, verifiedAt: new Date() } : {};
}

/**
 * Pull the account's current stats and recent posts, derive the metrics, and
 * persist them. followerCount is written to its own column as well as into
 * metrics, because the calls feed and the terms advisor both read the column.
 *
 * It also re-reads the proof, which is how every account connected before
 * these columns existed becomes proven: nothing was backfilled, because
 * nothing had been checked, so the first sync after this deploy is where the
 * check actually happens.
 */
export async function syncAccount(accountId: string): Promise<SyncResult> {
  const accessToken = await freshAccessToken(accountId);

  const before = await prisma.socialAccount.findUniqueOrThrow({
    where: { id: accountId },
    select: { handle: true, verifiedAt: true, verifiedHandle: true },
  });

  const [user, posts] = await Promise.all([
    fetchUser(accessToken),
    fetchRecentPosts(accessToken, SAMPLE_SIZE),
  ]);

  const metrics = deriveMetrics(posts, user, "tiktok-api");
  const proof = proofFrom(user);

  // A creator who renames their account on TikTok keeps `handle` in step.
  //
  // Only for a row that was ALREADY proven, which is what makes this safe: the
  // name can only move on a row where the claim and the platform matched at
  // least once, so it can never be used to rename a claim into an account
  // somebody else holds. Without this, a rename would quietly un-prove an
  // honest creator and stop their money until an operator noticed.
  const renamed =
    accountIsProven(before) &&
    proof.verifiedHandle != null &&
    proof.verifiedHandle !== normalizeHandle(before.handle);

  const data = {
    followerCount: user.followerCount ?? null,
    metrics,
    externalId: user.openId || undefined,
    lastSyncedAt: new Date(),
    ...proof,
  };

  let account: { handle: string };
  try {
    account = await prisma.socialAccount.update({
      where: { id: accountId },
      data: renamed ? { ...data, handle: proof.verifiedHandle } : data,
      select: { handle: true },
    });
  } catch (e) {
    // The new name is already on another row (@@unique([platform, handle])).
    // Sync the numbers anyway and leave the handle where it is: the proof then
    // disagrees with the claim, which is a state the console shows and a
    // person resolves. Losing the metrics over a label would be the worse
    // trade.
    if (!renamed || !isUniqueViolation(e)) throw e;
    account = await prisma.socialAccount.update({
      where: { id: accountId },
      data,
      select: { handle: true },
    });
  }

  return {
    handle: account.handle,
    followerCount: metrics.followerCount,
    sampleSize: metrics.sampleSize,
    engagementRateByFollowers: metrics.engagementRateByFollowers,
  };
}

/**
 * Postgres said this row would duplicate a unique index.
 *
 * Three call sites below care, and all three mean the same thing by it: the
 * TikTok account that just authorized is already proven on some other row.
 * Since 20261129000000 that index covers proven rows only, so this is never
 * two people merely claiming the same handle — that is allowed now.
 */
function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002"
  );
}

/**
 * Attach a freshly authorized TikTok connection to a creator.
 *
 * This function is where impersonation was possible, so it is worth being
 * precise about what changed.
 *
 * It used to end with a fallback that adopted ANY unconnected TikTok row the
 * creator had and deliberately left its `handle` alone, on the reasoning that
 * the creator's own "@wine.blind" was more useful than TikTok's display name.
 * That reasoning was sound about display_name and wrong about everything else:
 * it meant a row claiming somebody else's handle could have a live token and a
 * real follower count hung off it, and from that moment nothing in the product
 * could tell the claim from the account.
 *
 * The fallback now needs the @username, which `profile_deep_link` carries and
 * which the client has been fetching all along. Three outcomes:
 *
 *  - the account that authorized is the one a row claims → that row is proven;
 *  - it is a DIFFERENT account → the authorized account gets its own row,
 *    proven, and the claim is left standing and unproven. Nothing is deleted
 *    and nobody is accused: an honest typo and an impostor produce the same
 *    pair of rows, and which it was is a judgement for whoever reads the
 *    console, not for a function;
 *  - no readable @username (the scope was refused, the field was empty) → the
 *    old adopt-the-row behaviour, unchanged, with nothing proved. A connection
 *    that cannot be checked must still work; it just must not claim anything.
 */
export type LinkResult =
  /** The account that authorized is the account this row says it is. */
  | { outcome: "proven"; accountId: string; handle: string }
  /** Connected, nothing proved: no readable @username came back. */
  | { outcome: "unchecked"; accountId: string }
  /** A different account authorized. `accountId` is the NEW proven row. */
  | { outcome: "mismatch"; accountId: string; claimed: string; actual: string }
  /** The account that authorized is already on another creator's row, so it
   *  was not attached to this one. Two creator rows cannot hold one TikTok
   *  account, and quietly moving it would be a way to take somebody's
   *  connection off them. */
  | { outcome: "taken"; actual: string };

export async function linkConnection(
  creatorId: string,
  tokens: {
    accessToken: string;
    refreshToken: string;
    openId: string;
    scopes: string[];
    expiresAt: Date;
  },
  profile: { handle: string; followerCount?: number; profileDeepLink?: string },
): Promise<LinkResult> {
  const actual = handleFromProfileLink(profile.profileDeepLink);

  const data = {
    externalId: tokens.openId || null,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    tokenExpiresAt: tokens.expiresAt,
    scopes: tokens.scopes,
    followerCount: profile.followerCount ?? undefined,
    ...(actual ? { verifiedHandle: actual, verifiedAt: new Date() } : {}),
  };

  const settled = (accountId: string, claimed: string): LinkResult => {
    if (!actual) return { outcome: "unchecked", accountId };
    return normalizeHandle(claimed) === actual
      ? { outcome: "proven", accountId, handle: actual }
      : { outcome: "mismatch", accountId, claimed: normalizeHandle(claimed), actual };
  };

  // 1. An account we have seen before. open_id is the anchor: a handle can
  //    change on the platform, open_id cannot, so this is a reconnection of
  //    the same account however it is named now.
  const byOpenId = tokens.openId
    ? await prisma.socialAccount.findFirst({
        where: { creatorId, platform: "TIKTOK", externalId: tokens.openId },
      })
    : null;
  if (byOpenId) {
    // Renamed since we last saw it, on a row that had already proved itself:
    // follow the name. Safe for the reason syncAccount gives — the claim and
    // the platform must have agreed once for the row to be proven at all.
    const renamed =
      accountIsProven(byOpenId) && actual != null && actual !== normalizeHandle(byOpenId.handle);
    try {
      await prisma.socialAccount.update({
        where: { id: byOpenId.id },
        data: renamed ? { ...data, handle: actual } : data,
      });
    } catch (e) {
      if (!renamed || !isUniqueViolation(e)) throw e;
      await prisma.socialAccount.update({ where: { id: byOpenId.id }, data });
      return settled(byOpenId.id, byOpenId.handle);
    }
    return settled(byOpenId.id, renamed ? (actual as string) : byOpenId.handle);
  }

  // 2. The row that claims this exact account — the honest creator whose typed
  //    handle turns out to be right. Compared case-insensitively, because
  //    "@Wine.Blind" and "wine.blind" are one account and a creator who
  //    capitalised their own name is not a stranger.
  if (actual) {
    const claiming = await prisma.socialAccount.findFirst({
      where: {
        creatorId,
        platform: "TIKTOK",
        handle: { equals: actual, mode: "insensitive" },
      },
    });
    if (claiming) {
      try {
        await prisma.socialAccount.update({ where: { id: claiming.id }, data });
      } catch (e) {
        // The proven-handle index (see migrations/20261129000000) only binds
        // rows that are proven, so writing the proof is the moment a claim can
        // collide — with a row on ANOTHER creator that already proved this
        // same account. Two creator rows cannot both hold one TikTok account,
        // and a second token is not a reason to take it off the first.
        if (isUniqueViolation(e)) return { outcome: "taken", actual };
        throw e;
      }
      return { outcome: "proven", accountId: claiming.id, handle: actual };
    }
  }

  const unconnected = await prisma.socialAccount.findFirst({
    where: { creatorId, platform: "TIKTOK", externalId: null },
    orderBy: { id: "asc" },
  });

  // 3a. Nothing readable came back, so there is nothing to compare and nothing
  //     to assert. Behave exactly as this function did before the proof
  //     columns existed: adopt the row rather than making a duplicate, and
  //     leave `handle` alone.
  if (!actual) {
    if (unconnected) {
      await prisma.socialAccount.update({ where: { id: unconnected.id }, data });
      return { outcome: "unchecked", accountId: unconnected.id };
    }
    const made = await prisma.socialAccount.create({
      data: { creatorId, platform: "TIKTOK", handle: profile.handle, ...data },
    });
    return { outcome: "unchecked", accountId: made.id };
  }

  // 3b. The authorized account has no row here. Give it one, under its real
  //     name and proven — and leave any unproven claim exactly where it is.
  try {
    const made = await prisma.socialAccount.create({
      data: { creatorId, platform: "TIKTOK", handle: actual, ...data },
    });
    return unconnected
      ? {
          outcome: "mismatch",
          accountId: made.id,
          claimed: normalizeHandle(unconnected.handle),
          actual,
        }
      : { outcome: "proven", accountId: made.id, handle: actual };
  } catch (e) {
    // @@unique([platform, handle]): this TikTok account is already on some
    // creator's row. Not ours — case 2 would have found it — so it is somebody
    // else's, and the token is not enough reason to take it off them. Said out
    // loud rather than swallowed, because the two ways to get here are an
    // operator who typed the account in twice and a genuine collision worth
    // looking at.
    if (isUniqueViolation(e)) return { outcome: "taken", actual };
    throw e;
  }
}
