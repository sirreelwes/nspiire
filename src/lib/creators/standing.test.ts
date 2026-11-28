import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FOLLOWER_FLOORS,
  HOUSE_LINE,
  HOUSE_REQUIREMENTS,
  asAudienceMinimum,
  asPlatform,
  bestAccount,
  bestAvgViews,
  canAnswer,
  canSeeCall,
  effectiveRequirements,
  freeByReach,
  freeByUncheckedReach,
  hasAccess,
  meetsFollowerFloor,
  meetsRequirements,
  membershipPrice,
  parseRequirements,
  qualifiedPlatforms,
  requirementsLine,
  seesFullBrief,
  shortfalls,
  standingOf,
  tierOf,
  withPricedPlatforms,
} from "./standing.ts";
import type { Audience } from "./standing.ts";

/**
 * The audience line, checked.
 *
 * Two decisions ride on this file — whether a creator pays and whether they
 * can answer a brand — so the cases that matter are the boundaries and the
 * blanks. Every "any, not all" assertion below is load-bearing: flipping one
 * to ALL would quietly lock out the single-platform creator who is the most
 * common case on the product.
 */

/** An account read off the platform — the only kind that clears anything. */
const on = (
  platform: Audience["platform"],
  followerCount: number | null,
  avgViews: number | null = null,
): Audience => ({
  platform,
  followerCount,
  avgViews,
  synced: true,
});

/** The same account as the creator typed it at signup, never checked. */
const claimed = (
  platform: Audience["platform"],
  followerCount: number | null,
  avgViews: number | null = null,
): Audience => ({ ...on(platform, followerCount, avgViews), synced: false });

/* ------------------------------------------------------------- the house line */

test("the line is 5,000 on TikTok and 1,000 on Instagram", () => {
  assert.equal(FOLLOWER_FLOORS.TIKTOK, 5_000);
  assert.equal(FOLLOWER_FLOORS.INSTAGRAM, 1_000);
  assert.equal(HOUSE_LINE, "5,000 on TikTok or 1,000 on Instagram");
});

test("the floor is a floor, not a threshold above it", () => {
  assert.equal(meetsFollowerFloor("TIKTOK", 4_999), false);
  assert.equal(meetsFollowerFloor("TIKTOK", 5_000), true);
  assert.equal(meetsFollowerFloor("INSTAGRAM", 999), false);
  assert.equal(meetsFollowerFloor("INSTAGRAM", 1_000), true);
});

test("a missing count is not a pass", () => {
  assert.equal(meetsFollowerFloor("TIKTOK", null), false);
  assert.equal(meetsFollowerFloor("TIKTOK", undefined), false);
  assert.equal(meetsFollowerFloor("TIKTOK", Number.NaN), false);
});

test("asPlatform takes a form field and refuses a made-up one", () => {
  assert.equal(asPlatform("tiktok"), "TIKTOK");
  assert.equal(asPlatform("TIKTOK"), "TIKTOK");
  assert.equal(asPlatform("myspace"), null);
  assert.equal(asPlatform(""), null);
  assert.equal(asPlatform(null), null);
});

/* ------------------------------------------------------------------- access */

test("one account over the line makes the whole product free", () => {
  assert.equal(freeByReach([on("TIKTOK", 80_000)]), true);
  assert.equal(freeByReach([on("INSTAGRAM", 1_200)]), true);
  // Short on TikTok, fine on Instagram: ANY, not all.
  assert.equal(freeByReach([on("TIKTOK", 2_000), on("INSTAGRAM", 1_400)]), true);
});

test("under every line is not free", () => {
  assert.equal(freeByReach([on("TIKTOK", 2_000), on("INSTAGRAM", 400)]), false);
  assert.equal(freeByReach([on("TIKTOK", null)]), false);
  assert.equal(freeByReach([]), false);
});

test("reach beats a subscription, and is never charged for", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  const paid = { membershipPaidUntil: new Date("2027-01-01T00:00:00Z") };
  assert.equal(tierOf(paid, [on("TIKTOK", 50_000)], now), "PRO");
  assert.equal(tierOf({ membershipPaidUntil: null }, [on("INSTAGRAM", 1_000)], now), "PRO");
});

test("a paid-up member under the line is Paid", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  const tier = tierOf(
    { membershipPaidUntil: new Date("2026-12-27T00:00:00Z") },
    [on("TIKTOK", 900)],
    now,
  );
  assert.equal(tier, "PAID");
  assert.equal(seesFullBrief(tier), true);
});

test("under the line and unpaid is Free — in, but on the headline only", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  const never = tierOf({ membershipPaidUntil: null }, [on("TIKTOK", 900)], now);
  const lapsed = tierOf(
    { membershipPaidUntil: new Date("2026-11-01T00:00:00Z") },
    [on("TIKTOK", 900)],
    now,
  );
  assert.equal(never, "FREE");
  assert.equal(lapsed, "FREE");
  assert.equal(seesFullBrief("FREE"), false);
  assert.equal(seesFullBrief(null), false);
  assert.equal(seesFullBrief("PRO"), true);
});

/* --------------------------------------------------------------- visibility */

test("a public call is seen by everyone, visitors included", () => {
  const call = { visibility: "PUBLIC", requirements: {} };
  assert.equal(canSeeCall(call, null), true);
  assert.equal(canSeeCall(call, [on("TIKTOK", 10)]), true);
});

test("a qualified-only call is seen only by those who meet it", () => {
  const call = { visibility: "QUALIFIED", requirements: {} };
  assert.equal(canSeeCall(call, null), false);
  assert.equal(canSeeCall(call, [on("TIKTOK", 4_999)]), false);
  assert.equal(canSeeCall(call, [on("TIKTOK", 5_000)]), true);
  // The call's own numbers, not the house line.
  const lowered = {
    visibility: "QUALIFIED",
    requirements: { minFollowers: { INSTAGRAM: 300 } },
  };
  assert.equal(canSeeCall(lowered, [on("INSTAGRAM", 400)]), true);
});

test("an unknown visibility reads as public, never as hidden", () => {
  assert.equal(canSeeCall({ visibility: undefined, requirements: {} }, null), true);
});

test("answering needs the full brief AND the audience — paying buys only the first", () => {
  const house = effectiveRequirements({});
  const small = [on("TIKTOK", 900)];
  assert.equal(canAnswer("PAID", house, small), false);
  assert.equal(canAnswer("PRO", house, [on("TIKTOK", 6_000)]), true);
  const lowered = effectiveRequirements({ minFollowers: { TIKTOK: 500 } });
  assert.equal(canAnswer("PAID", lowered, small), true);
  assert.equal(canAnswer("FREE", lowered, small), false);
});

test("the price says itself once", () => {
  assert.equal(membershipPrice(), "$9.99");
});

test("bestAccount ignores the accounts with no number", () => {
  const best = bestAccount([on("TIKTOK", null), on("INSTAGRAM", 3_000), on("X", 10)]);
  assert.deepEqual(best, on("INSTAGRAM", 3_000));
  assert.equal(best?.followerCount, 3_000);
  assert.equal(bestAccount([on("TIKTOK", null)]), null);
  assert.equal(bestAccount([]), null);
});

/* ----------------------------------------------------- what a call requires */

test("a call with nothing written on it asks the house line", () => {
  assert.deepEqual(effectiveRequirements({}), HOUSE_REQUIREMENTS);
  assert.deepEqual(effectiveRequirements(null), HOUSE_REQUIREMENTS);
  assert.deepEqual(effectiveRequirements("nonsense"), HOUSE_REQUIREMENTS);
  assert.deepEqual(effectiveRequirements({ minFollowers: {} }), HOUSE_REQUIREMENTS);
});

test("a malformed row is read as empty, never thrown on", () => {
  const none = { minFollowers: {}, minAvgViews: null };
  assert.deepEqual(parseRequirements({ minFollowers: { TIKTOK: "lots" } }), none);
  assert.deepEqual(parseRequirements({ minFollowers: { TIKTOK: -5 } }), none);
  assert.deepEqual(parseRequirements({ minFollowers: { MYSPACE: 400 } }), none);
  assert.deepEqual(parseRequirements([1, 2, 3]), none);
  assert.deepEqual(parseRequirements({ minAvgViews: "lots" }), none);
  assert.deepEqual(parseRequirements({ minAvgViews: 0 }), none);
  // Lower-case keys and decimals both land, because a brand's form field did.
  assert.deepEqual(parseRequirements({ minFollowers: { tiktok: 2_500.4 } }), {
    minFollowers: { TIKTOK: 2_500 },
    minAvgViews: null,
  });
  assert.deepEqual(parseRequirements({ minAvgViews: 9_500.7 }), {
    minFollowers: {},
    minAvgViews: 9_501,
  });
});

test("a typed minimum is digits, rounded, capped — or nothing", () => {
  assert.equal(asAudienceMinimum("5,000"), 5_000);
  assert.equal(asAudienceMinimum("5k"), 5);
  assert.equal(asAudienceMinimum(" 2500.6 "), 25_006);
  assert.equal(asAudienceMinimum(1_200.4), 1_200);
  // Blank means "don't ask about this platform", never "ask for zero".
  assert.equal(asAudienceMinimum(""), null);
  assert.equal(asAudienceMinimum("0"), null);
  assert.equal(asAudienceMinimum(null), null);
  assert.equal(asAudienceMinimum(undefined), null);
  assert.equal(asAudienceMinimum("abc"), null);
  assert.equal(asAudienceMinimum(5e12), 1_000_000_000);
});

test("a brand can ask for less than the house line", () => {
  const req = effectiveRequirements({ minFollowers: { TIKTOK: 500 } });
  assert.deepEqual(req, { minFollowers: { TIKTOK: 500 }, minAvgViews: null });
  assert.equal(meetsRequirements(req, [on("TIKTOK", 800)]), true);
  // And asking only about TikTok means Instagram is not a way in.
  assert.equal(meetsRequirements(req, [on("INSTAGRAM", 90_000)]), false);
});

test("clearing one of the platforms a call asks about is enough", () => {
  const req = HOUSE_REQUIREMENTS;
  assert.equal(meetsRequirements(req, [on("TIKTOK", 6_000)]), true);
  assert.equal(meetsRequirements(req, [on("TIKTOK", 2_000), on("INSTAGRAM", 1_000)]), true);
  assert.deepEqual(shortfalls(req, [on("TIKTOK", 6_000)]), []);
});

test("falling short says what was wanted and what they have", () => {
  const short = shortfalls(HOUSE_REQUIREMENTS, [
    on("TIKTOK", 2_000),
    on("INSTAGRAM", 100),
  ]);
  assert.deepEqual(short, [
    { kind: "followers", platform: "TIKTOK", need: 5_000, have: 2_000 },
    { kind: "followers", platform: "INSTAGRAM", need: 1_000, have: 100 },
  ]);
});

test("no account on the platform at all reads as nothing, not zero", () => {
  const short = shortfalls(HOUSE_REQUIREMENTS, [on("YOUTUBE", 400_000)]);
  assert.deepEqual(short, [
    { kind: "followers", platform: "TIKTOK", need: 5_000, have: null },
    { kind: "followers", platform: "INSTAGRAM", need: 1_000, have: null },
  ]);
});

test("the biggest account on a platform is the one that counts", () => {
  // Two TikTok handles, one of them big enough: the creator qualifies.
  const socials = [on("TIKTOK", 900), on("TIKTOK", 12_000)];
  assert.equal(meetsRequirements(HOUSE_REQUIREMENTS, socials), true);
});

/* ----------------------------------------------------- the reach route */

test("average views are a way in that followers never were", () => {
  // The account this whole route exists for: 255 followers, 9,500 views.
  const small = [on("TIKTOK", 255, 9_496)];
  assert.equal(meetsRequirements(HOUSE_REQUIREMENTS, small), false);

  const reach = effectiveRequirements({ minAvgViews: 5_000 });
  assert.deepEqual(reach, { minFollowers: {}, minAvgViews: 5_000 });
  assert.equal(meetsRequirements(reach, small), true);
});

test("a views-only call does not fall back to the house line", () => {
  // The trap: a brand clears both follower boxes and types a view count. If
  // the empty follower map re-read as the house line, the brand's own answer
  // would be overruled and the small account refused.
  const req = effectiveRequirements({ minFollowers: {}, minAvgViews: 8_000 });
  assert.deepEqual(req.minFollowers, {});
  assert.equal(req.minAvgViews, 8_000);
  assert.equal(meetsRequirements(req, [on("TIKTOK", 255, 9_496)]), true);
});

test("any one of the three routes is enough", () => {
  const req = effectiveRequirements({
    minFollowers: { TIKTOK: 5_000, INSTAGRAM: 1_000 },
    minAvgViews: 10_000,
  });
  // Followers only.
  assert.equal(meetsRequirements(req, [on("TIKTOK", 6_000, null)]), true);
  // Views only.
  assert.equal(meetsRequirements(req, [on("TIKTOK", 20, 11_000)]), true);
  // Instagram only.
  assert.equal(meetsRequirements(req, [on("INSTAGRAM", 1_200, 5)]), true);
  // None of them.
  assert.equal(meetsRequirements(req, [on("TIKTOK", 20, 400)]), false);
});

test("falling short of everything reports the views route too", () => {
  const req = effectiveRequirements({
    minFollowers: { TIKTOK: 5_000 },
    minAvgViews: 10_000,
  });
  assert.deepEqual(shortfalls(req, [on("TIKTOK", 255, 9_496)]), [
    { kind: "followers", platform: "TIKTOK", need: 5_000, have: 255 },
    // Rounded, because a mean is a fraction and "9496.33 views" is not a
    // sentence anybody wants to read about themselves.
    { kind: "views", need: 10_000, have: 9_496 },
  ]);
});

test("an account with nothing sampled has no average, not a zero", () => {
  const req = effectiveRequirements({ minAvgViews: 1_000 });
  assert.deepEqual(shortfalls(req, [on("TIKTOK", 80_000, null)]), [
    { kind: "views", need: 1_000, have: null },
  ]);
  assert.equal(bestAvgViews([on("TIKTOK", 80_000, null)]), null);
});

test("the best sampled account carries the reach route", () => {
  const socials = [on("TIKTOK", 255, 9_496), on("INSTAGRAM", 300, 120)];
  assert.equal(bestAvgViews(socials), 9_496);
  assert.equal(meetsRequirements(effectiveRequirements({ minAvgViews: 9_000 }), socials), true);
});

test("the reach route changes nothing about who pays", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  // High reach, small following: still under the house line for ACCESS. That
  // line is followers-only on purpose — what a brand may ask for and what
  // Nspiire charges are two different decisions.
  const standing = standingOf(
    { membershipPaidUntil: null },
    [on("TIKTOK", 255, 9_496)],
    now,
  );
  assert.equal(standing, BILLING_OPEN ? "UNPAID" : "GRACE");
  assert.equal(freeByReach([on("TIKTOK", 255, 9_496)]), false);
});

test("the line reads as a sentence in the order the copy wants", () => {
  assert.equal(
    requirementsLine({ minFollowers: { INSTAGRAM: 1_000, TIKTOK: 5_000 }, minAvgViews: null }),
    "5,000 on TikTok or 1,000 on Instagram",
  );
  assert.equal(requirementsLine({ minFollowers: { YOUTUBE: 25_000 }, minAvgViews: null }), "25,000 on YouTube");
  assert.equal(
    requirementsLine({
      minFollowers: { TIKTOK: 5_000, INSTAGRAM: 1_000, YOUTUBE: 2_000 },
      minAvgViews: null,
    }),
    "5,000 on TikTok, 1,000 on Instagram or 2,000 on YouTube",
  );
  assert.equal(requirementsLine({ minFollowers: {}, minAvgViews: null }), "no minimum");
  // The reach route sits last in the sentence wherever it appears.
  assert.equal(
    requirementsLine({ minFollowers: { TIKTOK: 5_000 }, minAvgViews: 10_000 }),
    "5,000 on TikTok or 10,000 average views",
  );
  assert.equal(
    requirementsLine({ minFollowers: {}, minAvgViews: 10_000 }),
    "10,000 average views",
  );
  assert.equal(
    requirementsLine({
      minFollowers: { TIKTOK: 5_000, INSTAGRAM: 1_000 },
      minAvgViews: 10_000,
    }),
    "5,000 on TikTok, 1,000 on Instagram or 10,000 average views",
  );
});

/* ------------------------------------------------- a figure nobody checked */

/**
 * The gates read a synced figure and nothing else, and these are the cases
 * that decide whether that is a policy or a lockout.
 *
 * The number a creator types at signup is the number they would type to make
 * their own membership free and to answer a call they were asked not to, so
 * crediting it is not a kindness — it prices the product off a field anybody
 * can fill in. What the tests below pin down is the other half: being
 * unchecked must never come out of this file looking like being too small.
 */

test("a follower count nobody checked is not a free membership", () => {
  assert.equal(freeByReach([on("TIKTOK", 80_000)]), true);
  assert.equal(freeByReach([claimed("TIKTOK", 80_000)]), false);

  // And it is reported as the thing it is, so the copy can say "connect"
  // rather than "grow".
  assert.equal(freeByUncheckedReach([claimed("TIKTOK", 80_000)]), true);
  assert.equal(freeByUncheckedReach([on("TIKTOK", 80_000)]), false);
  assert.equal(freeByUncheckedReach([claimed("TIKTOK", 40)]), false);
  assert.equal(freeByUncheckedReach([]), false);

  // One synced account over the line settles it whatever else is on file.
  assert.equal(freeByReach([claimed("INSTAGRAM", 9), on("TIKTOK", 80_000)]), true);
});

test("standing follows the checked numbers, not the typed ones", () => {
  const now = new Date("2026-11-27T00:00:00Z");
  const unpaid = { membershipPaidUntil: null };
  assert.equal(standingOf(unpaid, [on("TIKTOK", 80_000)], now), "FREE_BY_REACH");
  // Nobody is locked out by this — under the line without billing open is
  // GRACE, which still has access. See hasAccess().
  const standing = standingOf(unpaid, [claimed("TIKTOK", 80_000)], now);
  assert.equal(standing, BILLING_OPEN ? "UNPAID" : "GRACE");
  assert.equal(hasAccess(standing), !BILLING_OPEN);
});

test("the copy may only name a number we read ourselves", () => {
  // The bigger figure is the unchecked one, and this is the sentence that
  // would have quoted it as the reason their membership is free.
  const best = bestAccount([claimed("INSTAGRAM", 500_000), on("TIKTOK", 80_000)]);
  assert.deepEqual(best, on("TIKTOK", 80_000));
  assert.equal(bestAccount([claimed("TIKTOK", 80_000)]), null);
});

test("over the bar on their own figures is an unread account, not a shortfall", () => {
  const socials = [claimed("TIKTOK", 80_000)];
  assert.equal(meetsRequirements(HOUSE_REQUIREMENTS, socials), false);
  const short = shortfalls(HOUSE_REQUIREMENTS, socials);
  assert.deepEqual(short, [
    { kind: "unchecked", platform: "TIKTOK", need: 5_000, claimed: 80_000 },
    { kind: "followers", platform: "INSTAGRAM", need: 1_000, have: null },
  ]);

  // The list is MIXED, and this is the shape on the platform today: one
  // TikTok account, no Instagram, against a house line that asks about both.
  // Anything choosing between "connect" and "grow" has to branch on ANY
  // unchecked route — read as "every entry is unchecked" it tells a creator
  // whose figure clears the bar many times over to go away and grow.
  assert.equal(
    short.some((s) => s.kind === "unchecked"),
    true,
  );
  assert.equal(
    short.every((s) => s.kind === "unchecked"),
    false,
  );
  // Because one route is enough, reading that one account answers the call —
  // the missing Instagram never has to be filled in.
  assert.equal(meetsRequirements(HOUSE_REQUIREMENTS, [on("TIKTOK", 80_000)]), true);
});

test("a synced row on the same platform is what answers the bar", () => {
  const req = effectiveRequirements({ minFollowers: { TIKTOK: 5_000 } });
  // Their own claim is huge, the checked account is small: still short, and
  // the claim is what the page shows them.
  assert.deepEqual(shortfalls(req, [on("TIKTOK", 1_000), claimed("TIKTOK", 80_000)]), [
    { kind: "unchecked", platform: "TIKTOK", need: 5_000, claimed: 80_000 },
  ]);
  // Grown into it for real: nothing left to report.
  assert.deepEqual(shortfalls(req, [on("TIKTOK", 6_000), claimed("TIKTOK", 80_000)]), []);
});

test("short on their own numbers too reports their own numbers", () => {
  // The blank a synced-only read would leave here prints as "no account on
  // file" at somebody who has one, which is the worse of the two wrongs.
  const req = effectiveRequirements({ minFollowers: { TIKTOK: 5_000 } });
  assert.deepEqual(shortfalls(req, [claimed("TIKTOK", 2_000)]), [
    { kind: "followers", platform: "TIKTOK", need: 5_000, have: 2_000 },
  ]);
});

test("the views route counts a sample, never a hand entry", () => {
  const req = effectiveRequirements({ minAvgViews: 5_000 });
  assert.equal(meetsRequirements(req, [on("TIKTOK", 255, 9_496)]), true);
  assert.equal(meetsRequirements(req, [claimed("TIKTOK", 255, 9_496)]), false);
  assert.equal(bestAvgViews([claimed("TIKTOK", 255, 9_496)]), null);
  // "Nothing sampled" is the honest reading of a figure typed into the
  // console: nobody read those posts.
  assert.deepEqual(shortfalls(req, [claimed("TIKTOK", 255, 9_496)]), [
    { kind: "views", need: 5_000, have: null },
  ]);
});

test("a call asking for nothing still asks for the house line, checked", () => {
  // The default path, in the state every creator signs up in.
  const req = effectiveRequirements(null);
  assert.equal(meetsRequirements(req, [claimed("TIKTOK", 5_000)]), false);
  assert.equal(meetsRequirements(req, [on("TIKTOK", 5_000)]), true);
});

/* ------------------------------------------------- which platform, not just whether */

/**
 * Answering a call stopped being one question when a campaign could price
 * each platform separately: it is now something a creator does ON a platform,
 * for that platform's fee. So these pin down WHICH platforms clear, because
 * the answer is what a brand gets quoted.
 */

test("qualifying is per platform, and only where it was checked", () => {
  const req = effectiveRequirements({
    minFollowers: { TIKTOK: 5_000, INSTAGRAM: 1_000 },
  });
  // Big on Instagram by their own telling, read on TikTok. One of those is
  // worth money.
  assert.deepEqual(
    qualifiedPlatforms(req, [on("TIKTOK", 6_000), claimed("INSTAGRAM", 50_000)]),
    ["TIKTOK"],
  );
  assert.deepEqual(
    qualifiedPlatforms(req, [on("TIKTOK", 6_000), on("INSTAGRAM", 2_000)]),
    ["TIKTOK", "INSTAGRAM"],
  );
  assert.deepEqual(qualifiedPlatforms(req, [claimed("TIKTOK", 900_000)]), []);
});

test("a platform the call never asked about is not a way in", () => {
  // The brand asked for TikTok. A YouTube channel is not an opening it made.
  const req = effectiveRequirements({ minFollowers: { TIKTOK: 5_000 } });
  assert.deepEqual(
    qualifiedPlatforms(req, [on("TIKTOK", 6_000), on("YOUTUBE", 500_000)]),
    ["TIKTOK"],
  );
});

test("the views route qualifies the account that cleared it", () => {
  // minAvgViews is deliberately not keyed by platform, but a post still has
  // to go somewhere: the account whose views cleared the bar is the one that
  // earned the slot.
  const req = effectiveRequirements({ minAvgViews: 5_000 });
  assert.deepEqual(
    qualifiedPlatforms(req, [on("TIKTOK", 255, 9_496), on("INSTAGRAM", 300, 120)]),
    ["TIKTOK"],
  );
  // Hand-entered averages count for nothing here either.
  assert.deepEqual(qualifiedPlatforms(req, [claimed("TIKTOK", 255, 9_496)]), []);
});

test("qualified somewhere and able to answer are the same fact", () => {
  // Two functions, one truth: a non-empty platform list must mean an empty
  // shortfall list and the other way round. They are read by different
  // surfaces on the same page, and a disagreement would show a creator a
  // price over a button that refuses them.
  const cases: Audience[][] = [
    [],
    [on("TIKTOK", 6_000)],
    [claimed("TIKTOK", 900_000)],
    [on("INSTAGRAM", 1_000)],
    [on("TIKTOK", 255, 9_496)],
    [on("TIKTOK", 10), claimed("INSTAGRAM", 4_000)],
  ];
  for (const req of [
    HOUSE_REQUIREMENTS,
    effectiveRequirements({ minFollowers: { TIKTOK: 5_000 }, minAvgViews: 5_000 }),
  ]) {
    for (const socials of cases) {
      assert.equal(
        qualifiedPlatforms(req, socials).length > 0,
        meetsRequirements(req, socials),
        JSON.stringify({ req, socials }),
      );
    }
  }
});

/* ------------------------------------------------------- pricing is asking */

test("pricing a platform asks for it", () => {
  // A brand that put a price on an Instagram post has asked for Instagram
  // creators, whatever it typed in the follower boxes. Without this the price
  // would sit over a button nobody could ever press.
  const asked = effectiveRequirements({ minFollowers: { TIKTOK: 5_000 } });
  const req = withPricedPlatforms(asked, ["TIKTOK", "INSTAGRAM"]);
  assert.deepEqual(req.minFollowers, {
    TIKTOK: 5_000,
    INSTAGRAM: FOLLOWER_FLOORS.INSTAGRAM,
  });
  assert.deepEqual(qualifiedPlatforms(req, [on("INSTAGRAM", 1_000)]), [
    "INSTAGRAM",
  ]);
});

test("pricing never overrules a bar the brand typed", () => {
  const asked = effectiveRequirements({
    minFollowers: { TIKTOK: 5_000, INSTAGRAM: 40_000 },
  });
  const req = withPricedPlatforms(asked, ["INSTAGRAM"]);
  // Their own 40,000 stands. A price does not quietly lower it to the house
  // floor.
  assert.equal(req.minFollowers.INSTAGRAM, 40_000);
  assert.deepEqual(qualifiedPlatforms(req, [on("INSTAGRAM", 1_000)]), []);
});

test("a call that prices nothing per platform is left alone", () => {
  // Which is every call written before any of this, so it is the case that
  // must not move.
  assert.deepEqual(withPricedPlatforms(HOUSE_REQUIREMENTS, []), HOUSE_REQUIREMENTS);
});
