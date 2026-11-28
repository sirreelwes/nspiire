import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_POST_CENTS,
  bandFor,
  inDisplayOrder,
  normalizeBand,
  parsePayByPlatform,
  payBand,
  payForPlatforms,
  pricedPlatforms,
  rollUp,
} from "./band.ts";
import type { PayByPlatform } from "./band.ts";

/**
 * What a call pays, checked.
 *
 * Every number in this file ends up either on a poster a creator decides a
 * job by or in the box a brand commits money from, so the cases that matter
 * are the ones where a figure could quietly come out wrong: a platform the
 * brand never priced, a selection of two, a column somebody edited by hand.
 *
 * The one rule none of these may break is that adding a platform cannot cost
 * less than not adding it. Two platforms are two posts.
 */

const flat = (cents: number) => ({ minCents: cents, maxCents: cents });

/* ------------------------------------------------------------- the band */

test("one typed number is a flat rate, two are a band", () => {
  assert.deepEqual(normalizeBand(40_000, null), flat(40_000));
  assert.deepEqual(normalizeBand(null, 40_000), flat(40_000));
  assert.deepEqual(normalizeBand(40_000, 80_000), {
    minCents: 40_000,
    maxCents: 80_000,
  });
  // Typed backwards is still a band. Refusing a call over the order of two
  // fields would be this app being pedantic with somebody else's money.
  assert.deepEqual(normalizeBand(80_000, 40_000), {
    minCents: 40_000,
    maxCents: 80_000,
  });
  assert.equal(normalizeBand(null, null), null);
  assert.equal(normalizeBand(0, 0), null);
  assert.equal(normalizeBand(-500, null), null);
  assert.deepEqual(normalizeBand(5e12, null), flat(MAX_POST_CENTS));
});

test("the stored band is read back through the same normaliser", () => {
  assert.deepEqual(
    payBand({ payMinCents: 80_000, payMaxCents: 40_000 }),
    { minCents: 40_000, maxCents: 80_000 },
  );
  assert.equal(payBand({ payMinCents: null, payMaxCents: null }), null);
});

/* --------------------------------------------------- the per-platform map */

test("a platform map survives what a Json column can hold", () => {
  // The shape the composer writes.
  assert.deepEqual(
    parsePayByPlatform({
      TIKTOK: { minCents: 120_000, maxCents: 120_000 },
      INSTAGRAM: { minCents: 80_000, maxCents: 80_000 },
    }),
    { TIKTOK: flat(120_000), INSTAGRAM: flat(80_000) },
  );

  // Lower-case keys land, because a form field or a hand-edited row did.
  assert.deepEqual(parsePayByPlatform({ tiktok: { minCents: 500 } }), {
    TIKTOK: flat(500),
  });

  // And everything unreadable prices NOTHING rather than guessing: the
  // fallback is the call-wide band, which is a number the brand did type.
  assert.deepEqual(parsePayByPlatform({}), {});
  assert.deepEqual(parsePayByPlatform(null), {});
  assert.deepEqual(parsePayByPlatform("tiktok"), {});
  assert.deepEqual(parsePayByPlatform([1, 2]), {});
  assert.deepEqual(parsePayByPlatform({ MYSPACE: { minCents: 500 } }), {});
  assert.deepEqual(parsePayByPlatform({ TIKTOK: 500 }), {});
  assert.deepEqual(parsePayByPlatform({ TIKTOK: { minCents: "lots" } }), {});
  assert.deepEqual(parsePayByPlatform({ TIKTOK: { minCents: -5 } }), {});
});

test("the priced platforms read in the order the product talks about them", () => {
  const pay = parsePayByPlatform({
    YOUTUBE: { minCents: 300 },
    INSTAGRAM: { minCents: 200 },
    TIKTOK: { minCents: 100 },
  });
  assert.deepEqual(pricedPlatforms(pay), ["TIKTOK", "INSTAGRAM", "YOUTUBE"]);
  assert.deepEqual(pricedPlatforms({}), []);
  // De-duplicated as well as ordered: the same platform twice is one post.
  assert.deepEqual(inDisplayOrder(["INSTAGRAM", "TIKTOK", "INSTAGRAM"]), [
    "TIKTOK",
    "INSTAGRAM",
  ]);
});

/* ------------------------------------------------------------ what it pays */

test("a platform the brand never priced still pays the call's own band", () => {
  const pay: PayByPlatform = { TIKTOK: flat(120_000) };
  const callWide = { minCents: 50_000, maxCents: 50_000 };
  assert.deepEqual(bandFor(pay, "TIKTOK", callWide), flat(120_000));
  // The fallback, and the reason pricing TikTok does not make an Instagram
  // post free.
  assert.deepEqual(bandFor(pay, "INSTAGRAM", callWide), flat(50_000));
  assert.equal(bandFor(pay, "INSTAGRAM", null), null);
});

test("two platforms are two posts and two fees", () => {
  const pay: PayByPlatform = {
    TIKTOK: flat(120_000),
    INSTAGRAM: flat(80_000),
  };
  assert.deepEqual(payForPlatforms(pay, null, ["TIKTOK"]), flat(120_000));
  assert.deepEqual(payForPlatforms(pay, null, ["INSTAGRAM"]), flat(80_000));
  assert.deepEqual(
    payForPlatforms(pay, null, ["TIKTOK", "INSTAGRAM"]),
    flat(200_000),
  );
  // Order cannot change a total, and the same box ticked twice is one post.
  assert.deepEqual(
    payForPlatforms(pay, null, ["INSTAGRAM", "TIKTOK"]),
    flat(200_000),
  );
  assert.deepEqual(
    payForPlatforms(pay, null, ["TIKTOK", "TIKTOK"]),
    flat(120_000),
  );
});

test("adding a platform is never a discount", () => {
  const pay: PayByPlatform = {
    TIKTOK: { minCents: 40_000, maxCents: 90_000 },
    INSTAGRAM: { minCents: 10_000, maxCents: 20_000 },
  };
  const one = payForPlatforms(pay, null, ["TIKTOK"]);
  const both = payForPlatforms(pay, null, ["TIKTOK", "INSTAGRAM"]);
  assert.ok(one && both);
  assert.ok(both.minCents > one.minCents);
  assert.ok(both.maxCents > one.maxCents);
  assert.deepEqual(both, { minCents: 50_000, maxCents: 110_000 });
});

test("an unpriced platform rolls up at the call's own rate", () => {
  // The brand priced TikTok and left Instagram alone, so a creator taking
  // both is owed the TikTok rate plus one ordinary post.
  const pay: PayByPlatform = { TIKTOK: flat(120_000) };
  const callWide = flat(50_000);
  assert.deepEqual(
    payForPlatforms(pay, callWide, ["TIKTOK", "INSTAGRAM"]),
    flat(170_000),
  );
});

test("no platforms chosen is the call's own band, not nothing", () => {
  const callWide = { minCents: 40_000, maxCents: 80_000 };
  assert.deepEqual(payForPlatforms({ TIKTOK: flat(1) }, callWide, []), callWide);
  assert.equal(payForPlatforms({}, null, []), null);
});

test("a call that never said what it pays rolls up to nothing to show", () => {
  // Not to zero. "Ask me" and "nothing" are different answers, and printing
  // $0 on a poster would be this app inventing the second one.
  assert.equal(payForPlatforms({}, null, ["TIKTOK", "INSTAGRAM"]), null);
  assert.equal(rollUp([null, null]), null);
  assert.deepEqual(rollUp([null, flat(500)]), flat(500));
});
