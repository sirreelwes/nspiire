import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Optimistic gate in front of the operator console.
 *
 * Next 16 renamed middleware.ts to proxy.ts; the docs are explicit that this
 * layer is for optimistic checks and NOT an authorization solution, so this
 * only looks for the presence of a session cookie. The signature is verified
 * server-side in requireOperator() (src/lib/auth/operator.ts), which is the
 * actual boundary — a forged cookie gets past this and dies there.
 *
 * What stays public, and why:
 *   /              the marketing page
 *   /campaigns     the public campaign calls "Get Nspiired" opens, and each
 *                  call's join prompt at /campaigns/<id>
 *   /creator/start the four steps behind "How it works"
 *   /creator/apply and the form at the end of them
 *   /login         obviously
 *   /terms         TikTok's review needs both of these reachable without
 *   /privacy       auth; gating them would fail the app submission
 *   /api/tiktok/callback   TikTok redirects the user here after consent, so it
 *                          cannot require a session. It is protected instead by
 *                          the CSRF state cookie it already checks.
 *   /api/tiktok/connect    not public, but reachable with a CREATOR cookie as
 *                          well as an operator's: it is how a creator proves
 *                          their own follower count, which is the only kind of
 *                          figure the membership line and the call bars count.
 *   /api/stripe/webhook    Stripe posts here server-to-server with no cookie
 *                          at all. It is protected instead by an HMAC over the
 *                          raw body under the endpoint secret — see
 *                          verifyWebhook() in lib/money/stripe.ts, which is a
 *                          stronger check than a session, not a weaker one.
 */

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/terms",
  "/privacy",
  "/api/tiktok/callback",
  // Stripe's webhook. This is the one route a stranger can POST to that
  // touches money, so it is worth being explicit about what guards it: the
  // signature check in lib/money/stripe.ts, which refuses a wrong secret, a
  // tampered body and a replayed request. The route verifies BEFORE it reads
  // the payload, and a failure returns 400 without touching the database.
  "/api/stripe/webhook",
  // A creator has to be able to reach their own sign-in and accept an invite
  // before they have any session at all.
  "/creator/login",
  "/creator/set-password",
  // The four steps behind "Get Nspiired" on the marketing page, and the
  // application form at the end of them. Both are read BEFORE there is any
  // session to check — gating them would redirect every visitor to the login
  // form they exist to explain.
  //
  // /creator/pending is deliberately NOT here. An applicant waiting on a
  // decision has a session like anyone else, so the cookie check below lets
  // them through; it is requireCreator() that sends them there.
  "/creator/start",
  "/creator/apply",
  // Brands apply for themselves, so registration is public — the gate is
  // membership, not registration.
  "/brand/login",
  "/brand/apply",
  // Artist management and labels use the brand account model through their
  // own door.
  "/music",
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  // The public campaign feed and every call on it. A prefix rather than
  // entries in the set because each call is its own path. They only ever
  // read PUBLIC calls — see lib/calls/public.ts — and redirect a signed-in
  // member into /creator/calls.
  if (pathname === "/campaigns" || pathname.startsWith("/campaigns/")) {
    return NextResponse.next();
  }

  // Two different audiences, two different cookies. A creator session must NOT
  // open the operator console, and the operator cookie is not a creator
  // session either — /creator scopes every query to the id inside its own
  // cookie, so letting an operator cookie through would land on a page with no
  // creator to scope to. Signatures are checked server-side in
  // lib/auth/creator.ts; this only looks for presence.
  if (pathname === "/creator" || pathname.startsWith("/creator/")) {
    if (request.cookies.has("nspiire_creator")) return NextResponse.next();
    const login = new URL("/creator/login", request.url);
    return NextResponse.redirect(login);
  }

  // Three audiences, three cookies. A brand cookie opens neither the console
  // nor a creator's account, and neither of theirs opens the roster. Presence
  // only — lib/auth/brand.ts verifies the signature, and requireActiveBrand()
  // is what checks membership.
  if (pathname === "/brand" || pathname.startsWith("/brand/")) {
    if (request.cookies.has("nspiire_brand")) return NextResponse.next();
    return NextResponse.redirect(new URL("/brand/login", request.url));
  }

  // The one API route a creator reaches: connecting their own TikTok. It
  // takes either cookie because the console connects accounts by hand too,
  // and like everything here this is presence only — the route resolves the
  // creator from the signed session and ignores ?creatorId for them, so a
  // creator cookie cannot be pointed at somebody else's account.
  if (pathname === "/api/tiktok/connect") {
    if (
      request.cookies.has("nspiire_creator") ||
      request.cookies.has("nspiire_op")
    ) {
      return NextResponse.next();
    }
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (request.cookies.has("nspiire_op")) return NextResponse.next();

  // An API client should get a status code, not a login page. Redirecting
  // /api/* to /login means a fetch() that follows redirects resolves to HTML
  // with a 200 — a caller checking res.ok would read that as success.
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except Next's own assets and the favicon. Gating by exclusion
  // so a new route is private by default — the opposite mistake (a new page
  // added to an allowlist-by-omission) is the one that leaks a roster.
  //
  // opengraph-image belongs here with the favicon rather than in PUBLIC_PATHS:
  // it is a metadata file convention, not a page, and Next spells its URL
  // differently between dev and build (a ?hash today, a /segment if it ever
  // grows generateImageMetadata). The bare prefix covers every spelling. It
  // has to be reachable anonymously or the link preview silently dies —
  // Apple's scraper follows the redirect, finds /login, and shows a bare URL.
  //
  // The home-screen icons are here for the same reason, and it is the same
  // silent failure: iOS fetches apple-icon and Android fetches
  // manifest.webmanifest and the /app-icon PNGs it names before anyone has a
  // session, and a redirect to /login does not read as an error — the phone
  // just installs a blank tile. None of the four says anything a roster
  // wouldn't put on the marketing page.
  matcher: [
    "/((?!_next/static|_next/image|icon.svg|favicon.ico|opengraph-image|apple-icon|manifest.webmanifest|app-icon/).*)",
  ],
};
