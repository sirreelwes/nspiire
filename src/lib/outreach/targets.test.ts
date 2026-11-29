import { test } from "node:test";
import assert from "node:assert/strict";
import { compose, SENDERS, TARGETS, targetsFor } from "./targets.ts";

/* These pin the rules the email is written to, not the wording of it. The
   wording will change; the rules are why anyone would answer. */

test("every target carries a reason specific to that brand", () => {
  const reasons = TARGETS.map((t) => t.reason);
  assert.equal(new Set(reasons).size, reasons.length, "two brands share a reason");
  for (const t of TARGETS) {
    assert.ok(t.reason.length > 40, `${t.slug}: reason too thin to be specific`);
  }
});

test("slugs are unique, so a page keyed on one cannot collide", () => {
  const slugs = TARGETS.map((t) => t.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

test("no address is stored without the page it was read from", () => {
  // Scout's rule is about provenance, not about addresses: a model may name a
  // brand, never invent a stranger's inbox. An address someone can re-read on
  // the brand's own contact page is research and belongs here; one without a
  // source is a guess and does not.
  for (const t of TARGETS) {
    if (!t.contact) continue;
    assert.match(t.contact.address, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i, t.slug);
    assert.match(t.contact.source, /^https:\/\/\S+$/, `${t.slug}: no source`);
  }
});

test("an address cannot reach the data by any other field", () => {
  // The old blanket ban, kept where it still bites: prose is where an
  // unsourced address would slip in unnoticed.
  const prose = TARGETS.flatMap((t) => [
    t.name,
    t.reason,
    t.headline,
    t.note,
    t.routeIn,
    t.routeUrl,
  ]).join(" ");
  assert.doesNotMatch(prose, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
});

test("a brand with no published address says so rather than guessing", () => {
  for (const t of TARGETS) {
    if (t.contact) continue;
    assert.ok(t.routeIn && t.routeIn.length > 20, `${t.slug}: no route in`);
  }
});

test("the draft obeys the house rules for a first email", () => {
  for (const t of TARGETS) {
    const body = compose(t);
    assert.doesNotMatch(body, /!/, `${t.slug}: exclamation mark`);
    assert.doesNotMatch(body, /hope this finds you well/i, `${t.slug}: filler opener`);
    assert.doesNotMatch(
      body,
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
      `${t.slug}: emoji`,
    );
    assert.ok(body.includes(t.reason), `${t.slug}: reason missing from the body`);
    assert.match(body, /Worth fifteen minutes\?$/m, `${t.slug}: no clear ask`);
  }
});

test("the draft never names Peppermayo", () => {
  // It is the strongest line available and it is somebody else's name. It goes
  // in by hand, once they have agreed to it.
  for (const t of TARGETS) {
    assert.doesNotMatch(compose(t), /peppermayo/i, `${t.slug}`);
  }
});

test("only the opening line changes with the sender", () => {
  const t = TARGETS[0];
  const wes = compose(t, "Wes").split("\n");
  const gabi = compose(t, "Gabi").split("\n");
  assert.notEqual(wes[0], gabi[0]);
  assert.ok(wes[0].startsWith(SENDERS.Wes.opener));
  assert.ok(gabi[0].startsWith(SENDERS.Gabi.opener));
  // Everything after the opener and before the signature is identical.
  assert.deepEqual(wes.slice(1, -2), gabi.slice(1, -2));
  assert.equal(wes.at(-2), "Wes Bailey");
  assert.equal(gabi.at(-2), "Gabi");
});

test("the list splits cleanly between the two of them", () => {
  const wes = targetsFor("Wes");
  const gabi = targetsFor("Gabi");
  assert.equal(wes.length + gabi.length, TARGETS.length);
  assert.ok(wes.length > 0 && gabi.length > 0);
  // Both Austin meetings are Wes's — he is the one who can take them.
  assert.deepEqual(
    TARGETS.filter((t) => t.tier === 1).map((t) => t.owner),
    ["Wes", "Wes"],
  );
});
