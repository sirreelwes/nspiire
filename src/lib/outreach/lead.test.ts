import { test } from "node:test";
import assert from "node:assert/strict";
import { inOrder, outreachLead, words } from "./lead.ts";
import { TARGETS, targetsFor } from "./targets.ts";

const ordered = inOrder(TARGETS);

test("the Austin meetings lead, because their timing decays", () => {
  assert.deepEqual(ordered.slice(0, 2).map((t) => t.slug), ["jetty", "tecovas"]);
});

test("after them it is paid-tier share, not category", () => {
  const after = ordered.slice(2);
  const pcts = after.map((t) => t.paidTierPct ?? 0);
  assert.deepEqual(pcts, [...pcts].sort((a, b) => b - a));
  // The old grouping put a 21% brand above a 69% one purely for being in
  // tier 2. That is the bug this ordering exists to fix.
  const frankie = after.findIndex((t) => t.slug === "frankie-shop");
  const dolls = after.findIndex((t) => t.slug === "dolls-kill");
  assert.ok(frankie < dolls);
});

test("the lead names the brand that is next and why", () => {
  const { lead, follow } = outreachLead(ordered);
  assert.match(lead, /^Jetty first — /);
  assert.match(follow, /^Then twenty more, three at a time\./);
});

test("a brand with no tracked programme leads on its own reason", () => {
  const jetty = TARGETS.find((t) => t.slug === "jetty");
  assert.ok(jetty && jetty.paidTierPct === undefined);
  assert.doesNotMatch(outreachLead([jetty]).lead, /%/);
  assert.match(outreachLead([jetty]).follow, /only one left/);
});

test("a brand with a figure leads on the figure", () => {
  const one = TARGETS.find((t) => t.slug === "frankie-shop");
  assert.ok(one);
  assert.match(outreachLead([one]).lead, /69% of their creator partnerships/);
});

test("no first person anywhere in the lead", () => {
  for (const t of TARGETS) {
    const { lead, follow } = outreachLead(inOrder([t]));
    assert.doesNotMatch(`${lead} ${follow}`, /\b(I|I'm|I'll|we|we're|my|our)\b/i, t.slug);
  }
});

test("an empty list says so rather than rendering a headless page", () => {
  const { lead } = outreachLead([]);
  assert.match(lead, /Nothing to write today/);
});

test("each person's list orders independently", () => {
  for (const who of ["Wes", "Gabi"] as const) {
    const mine = inOrder(targetsFor(who));
    assert.ok(mine.length > 0);
    assert.match(outreachLead(mine).lead, new RegExp(`^${mine[0].name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} first`));
  }
});

test("words reads small numbers and gives up gracefully", () => {
  assert.equal(words(3), "three");
  assert.equal(words(20), "twenty");
  assert.equal(words(21), "21");
});
