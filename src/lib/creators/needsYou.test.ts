import { test } from "node:test";
import assert from "node:assert/strict";
import { needsYou } from "./needsYou.ts";

const none = { firstName: "Maya", toReview: 0, toRead: 0, toSign: 0 };

/* The ranking is the whole point of this module — a creator who lands here
   with five things waiting should be looking at the costliest one. These
   tests pin the order rather than the wording, except where the wording is
   the thing that was wrong before: no first person, anywhere. */

test("money to sign off outranks everything else", () => {
  const { lead } = needsYou({
    ...none, toSign: 2, toRead: 3, toReview: 4, toAnswer: 1, callsOpen: 5,
  });
  assert.match(lead, /2 deals need your sign-off/);
});

test("a brand that asked outranks drafts, calls and the shortlist", () => {
  const { lead } = needsYou({ ...none, toAnswer: 1, toRead: 2, callsOpen: 3, toReview: 4 });
  assert.match(lead, /1 brand asked to work with you/);
});

test("being picked leads, but not over an unread draft", () => {
  assert.match(needsYou({ ...none, justChosen: 1 }).lead, /you got picked\./);
  assert.match(
    needsYou({ ...none, justChosen: 1, toRead: 1 }).lead,
    /1 email is written/,
  );
});

test("open calls outrank the shortlist", () => {
  const { lead } = needsYou({ ...none, callsOpen: 2, toReview: 9 });
  assert.match(lead, /there are 2 calls open/);
});

test("a shortlist of more than one names the pick", () => {
  const { follow } = needsYou({ ...none, toReview: 3, pick: "Peppermayo" });
  assert.equal(follow, "If you only do one, start with Peppermayo.");
});

test("singular and plural both read as English", () => {
  assert.match(needsYou({ ...none, toSign: 1 }).lead, /1 deal needs/);
  assert.match(needsYou({ ...none, toRead: 1 }).lead, /1 email is written/);
  assert.match(needsYou({ ...none, toRead: 2 }).lead, /2 emails are written/);
  assert.match(needsYou({ ...none, callsOpen: 1 }).lead, /there is 1 call open/);
  assert.match(needsYou({ ...none, toReview: 1 }).lead, /there is 1 brand worth/);
});

test("nothing waiting still says something true", () => {
  const { lead, follow } = needsYou(none);
  assert.match(lead, /nothing needs you right now/);
  assert.ok(follow.length > 0);
});

/* The reason this module exists in this shape. These lines used to be spoken
   by an agent with a name; a creator should be reading what is true, not a
   character telling them.
   Every branch, checked for the first person it must never slip back into. */
test("no branch speaks in the first person", () => {
  const branches = [
    none,
    { ...none, toSign: 1 },
    { ...none, toAnswer: 1 },
    { ...none, justChosen: 1 },
    { ...none, justChosen: 2 },
    { ...none, toRead: 1 },
    { ...none, callsOpen: 1 },
    { ...none, toReview: 1 },
    { ...none, toReview: 3, pick: "Peppermayo" },
    { ...none, toReview: 3 },
  ];
  for (const input of branches) {
    const { lead, follow } = needsYou(input);
    for (const line of [lead, follow]) {
      assert.doesNotMatch(
        line,
        /\b(I|I'm|I'll|I'd|I've|me|my)\b/,
        `first person in: ${line}`,
      );
    }
  }
});
