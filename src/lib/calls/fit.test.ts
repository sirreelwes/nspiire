import { test } from "node:test";
import assert from "node:assert/strict";
import {
  byFit,
  byNewest,
  fitBand,
  fitBasis,
  isStale,
  keywordTerms,
  matchesKeyword,
  sizeBand,
  type CreatorSignals,
  type Fitted,
  type Searchable,
} from "./fit.ts";
import type { Ranked } from "./prominence.ts";

const ranked = (payMaxCents: number | null, day = 1): Ranked => ({
  payMaxCents,
  payMinCents: null,
  spots: null,
  createdAt: new Date(`2026-11-${String(day).padStart(2, "0")}T00:00:00Z`),
});

/* ------------------------------------------------------------------ bands */

test("a judged score lands in one of three bands", () => {
  assert.equal(fitBand({ score: 0.91 }, false), 2);
  assert.equal(fitBand({ score: 0.66 }, false), 2);
  assert.equal(fitBand({ score: 0.65 }, false), 1);
  assert.equal(fitBand({ score: 0.34 }, false), 1);
  assert.equal(fitBand({ score: 0.1 }, false), 0);
});

test("a judgement overrules the word match, in both directions", () => {
  // The skincare call a beauty creator's niche never matched.
  assert.equal(fitBand({ score: 0.8 }, false), 2);
  // And the call that says "beauty" about something they do not make.
  assert.equal(fitBand({ score: 0.05 }, true), 0);
});

test("unjudged falls back to the word match, and never reaches the top band", () => {
  assert.equal(fitBand(null, true), 1);
  assert.equal(fitBand(null, false), 0);
});

test("fit orders the feed, and what it pays breaks the tie inside a band", () => {
  const card = (id: string, band: 0 | 1 | 2, pay: number | null): Fitted & { id: string } => ({
    id,
    band,
    call: ranked(pay),
  });
  const order = [
    card("fair-rich", 1, 900_00),
    card("strong-poor", 2, 100_00),
    card("strong-rich", 2, 400_00),
    card("no", 0, 999_00),
  ]
    .sort(byFit)
    .map((c) => c.id);
  assert.deepEqual(order, ["strong-rich", "strong-poor", "fair-rich", "no"]);
});

test("the other position of the toggle is newest, whatever the fit", () => {
  const card = (id: string, band: 0 | 1 | 2, day: number) => ({
    id,
    band,
    call: ranked(100_00, day),
  });
  const order = [card("old-strong", 2, 1), card("new-weak", 0, 20)]
    .sort(byNewest)
    .map((c) => c.id);
  assert.deepEqual(order, ["new-weak", "old-strong"]);
});

/* ------------------------------------------------------------------ basis */

const signals: CreatorSignals = {
  niche: "Beauty and skincare",
  makes: "Short get-ready-with-me videos, shot at home",
  formats: ["Dedicated video", "Story set"],
  audience: [{ platform: "TIKTOK", followerCount: 41_200 }],
};

const callText = {
  title: "Winter skin edit",
  looking: "Skincare creators who film in daylight",
  format: "Dedicated video",
  deliverables: "One 30s video",
  vibe: "soft, bare, unhurried",
};

test("the same creator and the same call give the same basis", () => {
  assert.equal(fitBasis(signals, callText), fitBasis(signals, callText));
});

test("the order formats and accounts come back in does not change the basis", () => {
  const shuffled: CreatorSignals = {
    ...signals,
    formats: ["Story set", "Dedicated video"],
    audience: [
      { platform: "TIKTOK", followerCount: 41_200 },
      { platform: "INSTAGRAM", followerCount: 8_000 },
    ],
  };
  const other: CreatorSignals = {
    ...signals,
    audience: [
      { platform: "INSTAGRAM", followerCount: 8_000 },
      { platform: "TIKTOK", followerCount: 41_200 },
    ],
  };
  assert.equal(fitBasis(shuffled, callText), fitBasis(other, callText));
});

test("rewriting the niche or the call makes the stored judgement stale", () => {
  const basis = fitBasis(signals, callText);
  assert.equal(isStale({ basis }, basis), false);

  const renamed = fitBasis({ ...signals, niche: "Home cooking" }, callText);
  assert.equal(isStale({ basis }, renamed), true);

  const rewritten = fitBasis(signals, { ...callText, looking: "Gamers" });
  assert.equal(isStale({ basis }, rewritten), true);
});

test("nothing stored is stale", () => {
  assert.equal(isStale(null, fitBasis(signals, callText)), true);
});

test("ordinary growth does not make it stale; a real step up does", () => {
  const basis = fitBasis(signals, callText);
  const grown = fitBasis(
    { ...signals, audience: [{ platform: "TIKTOK", followerCount: 48_900 }] },
    callText,
  );
  assert.equal(isStale({ basis }, grown), false);

  const bigger = fitBasis(
    { ...signals, audience: [{ platform: "TIKTOK", followerCount: 520_000 }] },
    callText,
  );
  assert.equal(isStale({ basis }, bigger), true);
});

test("a size band is the leading digit and the decade", () => {
  assert.equal(sizeBand(41_200), "4e4");
  assert.equal(sizeBand(48_999), "4e4");
  assert.equal(sizeBand(50_000), "5e4");
  assert.equal(sizeBand(1_200_000), "1e6");
  assert.equal(sizeBand(null), "none");
  assert.equal(sizeBand(0), "none");
});

/* ---------------------------------------------------------------- keyword */

const searchable: Searchable = {
  ...callText,
  payRange: "$400–800 a video",
  postingWindow: "15 – 24 Dec",
  brandAccount: { companyName: "Peppermayo" },
};

test("no query matches everything", () => {
  assert.equal(matchesKeyword(searchable, keywordTerms("")), true);
  assert.equal(matchesKeyword(searchable, keywordTerms(null)), true);
});

test("a word matches anywhere the brand typed, and the brand's own name", () => {
  assert.equal(matchesKeyword(searchable, keywordTerms("skin")), true);
  assert.equal(matchesKeyword(searchable, keywordTerms("daylight")), true);
  assert.equal(matchesKeyword(searchable, keywordTerms("peppermayo")), true);
  assert.equal(matchesKeyword(searchable, keywordTerms("swimwear")), false);
});

test("a partial word finds the longer one — swim finds swimwear", () => {
  const swim: Searchable = { ...searchable, title: "Summer swimwear" };
  assert.equal(matchesKeyword(swim, keywordTerms("swim")), true);
});

test("two words narrow rather than widen", () => {
  assert.equal(matchesKeyword(searchable, keywordTerms("winter skin")), true);
  assert.equal(matchesKeyword(searchable, keywordTerms("winter gaming")), false);
});

test("a one-letter term is dropped rather than matching everything", () => {
  assert.deepEqual(keywordTerms("a winter"), ["winter"]);
});

test("the query is capped, in length and in terms", () => {
  assert.equal(keywordTerms("x".repeat(200)).length, 1);
  assert.equal(keywordTerms("aa bb cc dd ee ff gg hh").length, 6);
});
