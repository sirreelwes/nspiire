import { test } from "node:test";
import assert from "node:assert/strict";
import { agreedIn } from "./agreed.ts";

/**
 * The reading of a consent form, checked in the direction that matters.
 *
 * Every case here is a way a form could lie about what somebody agreed to.
 * The rule being defended: nothing is treated as agreed unless a box carrying
 * it was actually ticked.
 */

function form(...agree: string[]): FormData {
  const f = new FormData();
  for (const v of agree) f.append("agree", v);
  return f;
}

test("a ticked box agrees to what it names", () => {
  assert.deepEqual(
    agreedIn(form("CREATOR_TERMS,PRIVACY_POLICY"), ["CREATOR_TERMS", "PRIVACY_POLICY"]),
    ["CREATOR_TERMS", "PRIVACY_POLICY"],
  );
});

test("an unticked box submits nothing, so nothing is agreed", () => {
  assert.deepEqual(agreedIn(form(), ["CREATOR_TERMS", "PRIVACY_POLICY"]), []);
});

test("two boxes each contribute what they cover", () => {
  assert.deepEqual(
    agreedIn(form("CREATOR_TERMS", "PRIVACY_POLICY"), ["CREATOR_TERMS", "PRIVACY_POLICY"]),
    ["CREATOR_TERMS", "PRIVACY_POLICY"],
  );
});

test("one of two boxes ticked agrees to only that one", () => {
  assert.deepEqual(
    agreedIn(form("PRIVACY_POLICY"), ["CREATOR_TERMS", "PRIVACY_POLICY"]),
    ["PRIVACY_POLICY"],
  );
});

test("a document the caller did not expect is ignored", () => {
  // A hand-crafted POST naming something else must not widen what is recorded.
  assert.deepEqual(agreedIn(form("PAYMENT_AGENCY"), ["PRIVACY_POLICY"]), []);
});

test("junk, whitespace and empties are not consent", () => {
  assert.deepEqual(agreedIn(form("", " , ,", "nonsense"), ["CREATOR_TERMS"]), []);
  assert.deepEqual(
    agreedIn(form(" CREATOR_TERMS , PRIVACY_POLICY "), ["CREATOR_TERMS"]),
    ["CREATOR_TERMS"],
  );
});

test("the result is in the caller's order, not the form's", () => {
  // So a count against the expected list is a sound check, which is how every
  // gate decides whether to let somebody through.
  assert.deepEqual(
    agreedIn(form("PRIVACY_POLICY,CREATOR_TERMS"), ["CREATOR_TERMS", "PRIVACY_POLICY"]),
    ["CREATOR_TERMS", "PRIVACY_POLICY"],
  );
});
