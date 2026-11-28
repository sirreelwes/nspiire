import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exchangeCode, fetchUser, tiktokConfig } from "@/lib/tiktok/client";
import { linkConnection, syncAccount, type LinkResult } from "@/lib/tiktok/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Send whoever authorized back where they came from, with something to read
 * rather than a bare JSON error.
 *
 * A creator lands on their own page with one of three words for the aside
 * there, and never TikTok's own error text: reflecting a third party's string
 * into a page is a habit worth not having, and "param_error" was never going
 * to help them anyway. The console gets the detail, because the detail is for
 * whoever can act on it.
 */
function back(
  to: { creatorId: string | null; returnTo?: string },
  params: Record<string, string>,
): never {
  if (to.returnTo === "creator") {
    const word = params.mismatch
      ? "mismatch"
      : params.connected
        ? "connected"
        : "failed";
    redirect(`/creator?tiktok=${word}`);
  }
  const q = new URLSearchParams(params);
  redirect(to.creatorId ? `/creators/${to.creatorId}?${q}` : `/dashboard?${q}`);
}

export async function GET(request: Request) {
  const cfg = tiktokConfig();
  const url = new URL(request.url);

  const jar = await cookies();
  const raw = jar.get("tiktok_oauth")?.value;
  jar.delete("tiktok_oauth");

  let saved: { state?: string; creatorId?: string; returnTo?: string } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    saved = {};
  }
  const creatorId = saved.creatorId ?? null;
  const to = { creatorId, returnTo: saved.returnTo };

  if (!cfg) back(to, { error: "TikTok is not configured." });

  // TikTok reports user-side failures on the query string, not by status code.
  const denied = url.searchParams.get("error");
  if (denied) {
    back(to, {
      error: url.searchParams.get("error_description") ?? `TikTok returned ${denied}.`,
    });
  }

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (!saved.state || !state || state !== saved.state) {
    back(to, { error: "That sign-in didn't match — start again." });
  }
  if (!code) back(to, { error: "TikTok didn't return an authorization code." });
  if (!creatorId) {
    back({ ...to, creatorId: null }, { error: "Lost track of which creator this was for." });
  }

  // Every redirect happens AFTER the try, never inside it: next/navigation's
  // redirect() works by throwing, so a back() between these braces would be
  // caught by the handler below and reported to the creator as "Could not
  // connect that account" — with NEXT_REDIRECT as the reason.
  let link: LinkResult;
  try {
    const tokens = await exchangeCode(cfg, code);
    const profile = await fetchUser(tokens.accessToken);
    link = await linkConnection(creatorId, tokens, {
      handle: profile.displayName || profile.openId,
      followerCount: profile.followerCount,
      // The field that makes a connection mean something. See
      // lib/tiktok/identity.ts for what is done with it.
      profileDeepLink: profile.profileDeepLink,
    });

    // Pull the first set of metrics straight away — a connection with no
    // numbers behind it is not much use to the agent. Skipped when nothing
    // was attached, because there is no account to sync.
    if (link.outcome !== "taken") await syncAccount(link.accountId);
  } catch (err) {
    back(to, {
      error: err instanceof Error ? err.message : "Could not connect that account.",
    });
  }

  // That TikTok account sits on a different creator row. Nothing was changed
  // here, and a token is not a reason to move somebody else's connection.
  if (link.outcome === "taken") {
    back(to, {
      error: `@${link.actual} is already connected to another creator here. Nothing was changed — an operator needs to say which row is the right one.`,
    });
  }

  // Connected, but the account that authorized is not the one this creator's
  // row claimed. Both rows are kept; see linkConnection for why this is
  // reported rather than refused.
  if (link.outcome === "mismatch") {
    back(to, { mismatch: `@${link.actual}`, claimed: `@${link.claimed}` });
  }

  back(to, { connected: "tiktok" });
}
