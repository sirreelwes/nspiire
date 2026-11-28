import { test } from "node:test";
import assert from "node:assert/strict";

import {
  accountIsProven,
  creatorIdentity,
  handleFromProfileLink,
  proveHandle,
} from "./identity.ts";

const NOW = new Date("2026-11-28T00:00:00Z");

test("handleFromProfileLink: reads the @username off the shapes TikTok returns", () => {
  assert.equal(handleFromProfileLink("https://www.tiktok.com/@wine.blind"), "wine.blind");
  assert.equal(handleFromProfileLink("https://tiktok.com/@wine.blind/"), "wine.blind");
  assert.equal(handleFromProfileLink("https://m.tiktok.com/@Wine.Blind"), "wine.blind");
  assert.equal(
    handleFromProfileLink("https://www.tiktok.com/@wine.blind?lang=en"),
    "wine.blind",
  );
  // A locale prefix must not read as the handle.
  assert.equal(handleFromProfileLink("https://www.tiktok.com/en/@wine.blind"), "wine.blind");
});

test("handleFromProfileLink: nothing is invented when there is no @ segment", () => {
  assert.equal(handleFromProfileLink(null), null);
  assert.equal(handleFromProfileLink(undefined), null);
  assert.equal(handleFromProfileLink(""), null);
  assert.equal(handleFromProfileLink("Wine Blind"), null);
  assert.equal(handleFromProfileLink("https://www.tiktok.com/"), null);
  assert.equal(handleFromProfileLink("https://www.tiktok.com/discover"), null);
  // Not TikTok at all: a link somebody else controls cannot prove a TikTok
  // account, however it is shaped.
  assert.equal(handleFromProfileLink("https://example.com/@wine.blind"), null);
  assert.equal(handleFromProfileLink("javascript:alert(1)"), null);
});

test("proveHandle: case and a leading @ are not differences", () => {
  assert.deepEqual(
    proveHandle({ claimed: "@Wine.Blind", profileDeepLink: "https://www.tiktok.com/@wine.blind" }),
    { outcome: "proven", handle: "wine.blind" },
  );
});

test("proveHandle: a different account is a mismatch, and names both", () => {
  assert.deepEqual(
    proveHandle({
      claimed: "realcreator",
      profileDeepLink: "https://www.tiktok.com/@someoneelse",
    }),
    { outcome: "mismatch", claimed: "realcreator", actual: "someoneelse" },
  );
});

test("proveHandle: no readable link proves nothing and accuses nobody", () => {
  assert.deepEqual(proveHandle({ claimed: "realcreator", profileDeepLink: null }), {
    outcome: "unreadable",
  });
  assert.deepEqual(
    proveHandle({ claimed: "realcreator", profileDeepLink: "Wine Blind" }),
    { outcome: "unreadable" },
  );
});

test("accountIsProven: a token alone is not proof", () => {
  // The impostor's row: they really did authorize an account, just not this one.
  assert.equal(
    accountIsProven({
      handle: "realcreator",
      verifiedAt: NOW,
      verifiedHandle: "impostor",
    }),
    false,
  );
  assert.equal(
    accountIsProven({ handle: "realcreator", verifiedAt: NOW, verifiedHandle: "realcreator" }),
    true,
  );
  assert.equal(
    accountIsProven({ handle: "realcreator", verifiedAt: null, verifiedHandle: "realcreator" }),
    false,
  );
  assert.equal(
    accountIsProven({ handle: "realcreator", verifiedAt: NOW, verifiedHandle: null }),
    false,
  );
  assert.equal(
    accountIsProven({ handle: "@RealCreator", verifiedAt: NOW, verifiedHandle: "realcreator" }),
    true,
  );
});

test("creatorIdentity: one proven account out of several is enough", () => {
  assert.deepEqual(
    creatorIdentity({
      identityVouchedAt: null,
      socials: [
        { handle: "someone", verifiedAt: null, verifiedHandle: null },
        { handle: "realcreator", verifiedAt: NOW, verifiedHandle: "realcreator" },
      ],
    }),
    { proven: true, vouched: false },
  );
});

test("creatorIdentity: the vouch is reported separately, never folded in", () => {
  assert.deepEqual(
    creatorIdentity({ identityVouchedAt: NOW, socials: [] }),
    { proven: false, vouched: true },
  );
  assert.deepEqual(
    creatorIdentity({
      identityVouchedAt: null,
      socials: [{ handle: "realcreator", verifiedAt: NOW, verifiedHandle: "impostor" }],
    }),
    { proven: false, vouched: false },
  );
});
