import { test } from "node:test";
import assert from "node:assert/strict";

import {
  FOLLOWER_FLOORS,
  HOUSE_LINE,
  HOUSE_REQUIREMENTS,
  asFollowerMinimum,
  asPlatform,
  bestAccount,
  canAnswer,
  canSeeCall,
  effectiveRequirements,
  freeByReach,
  meetsFollowerFloor,
  meetsRequirements,
  membershipPrice,
  parseRequirements,
  requirementsLine,
  seesFullBrief,
  shortfalls,
  tierOf,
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

const on = (platform: Audience["platform"], followerCount: number | null): Audience => ({
  platform,
  followerCount,
});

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
  assert.deepEqual(parseRequirements({ minFollowers: { TIKTOK: "lots" } }), {
    minFollowers: {},
  });
  assert.deepEqual(parseRequirements({ minFollowers: { TIKTOK: -5 } }), {
    minFollowers: {},
  });
  assert.deepEqual(parseRequirements({ minFollowers: { MYSPACE: 400 } }), {
    minFollowers: {},
  });
  assert.deepEqual(parseRequirements([1, 2, 3]), { minFollowers: {} });
  // Lower-case keys and decimals both land, because a brand's form field did.
  assert.deepEqual(parseRequirements({ minFollowers: { tiktok: 2_500.4 } }), {
    minFollowers: { TIKTOK: 2_500 },
  });
});

test("a typed minimum is digits, rounded, capped — or nothing", () => {
  assert.equal(asFollowerMinimum("5,000"), 5_000);
  assert.equal(asFollowerMinimum("5k"), 5);
  assert.equal(asFollowerMinimum(" 2500.6 "), 25_006);
  assert.equal(asFollowerMinimum(1_200.4), 1_200);
  // Blank means "don't ask about this platform", never "ask for zero".
  assert.equal(asFollowerMinimum(""), null);
  assert.equal(asFollowerMinimum("0"), null);
  assert.equal(asFollowerMinimum(null), null);
  assert.equal(asFollowerMinimum(undefined), null);
  assert.equal(asFollowerMinimum("abc"), null);
  assert.equal(asFollowerMinimum(5e12), 1_000_000_000);
});

test("a brand can ask for less than the house line", () => {
  const req = effectiveRequirements({ minFollowers: { TIKTOK: 500 } });
  assert.deepEqual(req, { minFollowers: { TIKTOK: 500 } });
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
    { platform: "TIKTOK", need: 5_000, have: 2_000 },
    { platform: "INSTAGRAM", need: 1_000, have: 100 },
  ]);
});

test("no account on the platform at all reads as nothing, not zero", () => {
  const short = shortfalls(HOUSE_REQUIREMENTS, [on("YOUTUBE", 400_000)]);
  assert.deepEqual(short, [
    { platform: "TIKTOK", need: 5_000, have: null },
    { platform: "INSTAGRAM", need: 1_000, have: null },
  ]);
});

test("the biggest account on a platform is the one that counts", () => {
  // Two TikTok handles, one of them big enough: the creator qualifies.
  const socials = [on("TIKTOK", 900), on("TIKTOK", 12_000)];
  assert.equal(meetsRequirements(HOUSE_REQUIREMENTS, socials), true);
});

test("the line reads as a sentence in the order the copy wants", () => {
  assert.equal(
    requirementsLine({ minFollowers: { INSTAGRAM: 1_000, TIKTOK: 5_000 } }),
    "5,000 on TikTok or 1,000 on Instagram",
  );
  assert.equal(requirementsLine({ minFollowers: { YOUTUBE: 25_000 } }), "25,000 on YouTube");
  assert.equal(
    requirementsLine({
      minFollowers: { TIKTOK: 5_000, INSTAGRAM: 1_000, YOUTUBE: 2_000 },
    }),
    "5,000 on TikTok, 1,000 on Instagram or 2,000 on YouTube",
  );
  assert.equal(requirementsLine({ minFollowers: {} }), "no minimum");
});
