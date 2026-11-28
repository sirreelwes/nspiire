import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authorizeUrl, tiktokConfig } from "@/lib/tiktok/client";
import { isOperator } from "@/lib/auth/operator";
import { currentCreatorId } from "@/lib/auth/creator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Kick off the TikTok Login Kit flow — for a creator connecting their own
 * account, or an operator connecting one from the console.
 *
 * `state` is a CSRF guard, not decoration: it is generated here, stored in an
 * httpOnly cookie, and compared on the way back. The creator id rides in the
 * same cookie so the callback knows who authorized without trusting the query
 * string.
 *
 * Where that id comes from is this route's whole security. A creator's comes
 * from their session and ?creatorId is ignored for them — it is the one
 * parameter that would otherwise let a signed-in creator hang somebody else's
 * TikTok account off their own round trip. An operator may name anybody,
 * which is what the console is for.
 *
 * A creator is here because they tapped a button, so their refusals are
 * redirects with something to read on the other end. The JSON answers are the
 * console's, where whoever reads one can go and fix it.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const operator = await isOperator();
  const session = await currentCreatorId();
  if (!operator && !session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // An operator's own creator session is a fallback, never an override: the
  // console sends the id of whoever's page the button was on.
  const creatorId = operator
    ? (url.searchParams.get("creatorId") ?? session)
    : session;
  const asCreator = !operator;

  const cfg = tiktokConfig();
  if (!cfg) {
    // Nothing a creator can do about this one, so it does not read like their
    // fault — and it must not read as "your numbers didn't count" either.
    if (asCreator) redirect("/creator?tiktok=off");
    return Response.json(
      {
        error:
          "TikTok is not configured. Set TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET and TIKTOK_REDIRECT_URI.",
      },
      { status: 503 },
    );
  }

  if (!creatorId) {
    // TikTok bouncing the user back HERE rather than to /callback is the
    // symptom of a redirect-URI mismatch, and it used to surface as a bare
    // "creatorId is required" — which sends you looking in entirely the wrong
    // place. If the request carries OAuth params, name the real problem.
    const looksLikeCallback =
      url.searchParams.has("code") ||
      url.searchParams.has("error") ||
      url.searchParams.has("error_code");

    if (looksLikeCallback) {
      const expected = new URL("/api/tiktok/callback", url.origin).toString();
      return Response.json(
        {
          error: "TikTok sent the user to /connect instead of /callback.",
          diagnosis:
            "TIKTOK_REDIRECT_URI does not match the callback route, or the value registered in the TikTok console differs from the one this app sends.",
          configuredRedirectUri: cfg.redirectUri,
          expectedRedirectUri: expected,
          matches: cfg.redirectUri === expected,
          tiktokSaid: {
            error: url.searchParams.get("error"),
            error_code: url.searchParams.get("error_code"),
            description: url.searchParams.get("error_description"),
          },
        },
        { status: 400 },
      );
    }

    return Response.json(
      {
        error: "creatorId is required",
        hint: "Open this from a creator's page rather than directly.",
        configuredRedirectUri: cfg.redirectUri,
      },
      { status: 400 },
    );
  }

  const state = randomBytes(16).toString("hex");
  const jar = await cookies();
  // returnTo rides along so the callback can send a creator to their own page
  // and an operator to the console. It is written here, read once, and only
  // ever compared against the literal "creator" — see the callback.
  jar.set(
    "tiktok_oauth",
    JSON.stringify({ state, creatorId, returnTo: asCreator ? "creator" : "console" }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    },
  );

  redirect(authorizeUrl(cfg, state));
}
