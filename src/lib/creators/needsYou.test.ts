import { test } from "node:test";
import assert from "node:assert/strict";
import { needsYou } from "./needsYou.ts";

const none = { firstName: "Maya", toSign: 0 };

/* The ranking is the whole point of this module — a creator who lands here
   with five things waiting should be looking at the costliest one. These
   tests pin the order rather than the wording, except where the wording is
   the thing that was wrong before: no first person, anywhere. */

test("money to sign off outranks everything else", () => {
  const { lead } = needsYou({ ...none, toSign: 2, toAnswer: 1, callsOpen: 5, justChosen: 1 });
  assert.match(lead, /2 deals need your sign-off/);
});

test("a brand that asked outranks being picked and open calls", () => {
  const { lead } = needsYou({ ...none, toAnswer: 1, justChosen: 1, callsOpen: 3 });
  assert.match(lead, /1 brand asked to work with you/);
});

test("being picked outranks open calls", () => {
  assert.match(needsYou({ ...none, justChosen: 1, callsOpen: 4 }).lead, /you got picked\./);
});

test("open calls are counted", () => {
  assert.match(needsYou({ ...none, callsOpen: 2 }).lead, /there are 2 calls open/);
});

test("singular and plural both read as English", () => {
  assert.match(needsYou({ ...none, toSign: 1 }).lead, /1 deal needs/);
  assert.match(needsYou({ ...none, callsOpen: 1 }).lead, /there is 1 call open/);
  assert.match(needsYou({ ...none, justChosen: 2 }).lead, /picked for 2 calls/);
});

test("nothing waiting still says something true — and never that Nspiire is out finding brands", () => {
  const { lead, follow } = needsYou(none);
  assert.match(lead, /nothing needs you right now/);
  assert.doesNotMatch(follow, /keeps looking|finding brands|find brands/);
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
    { ...none, callsOpen: 1 },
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
