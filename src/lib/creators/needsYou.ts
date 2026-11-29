/**
 * What needs this creator, and in what order.
 *
 * This is the line every signed-in creator page opens with. It used to be
 * spoken by an agent with a face and a name; that character is gone and the
 * ranking is not, because the ranking was the part doing the work. A
 * creator who lands on this product has between two and six things that might
 * want them, and the only question that matters on arrival is which one.
 *
 * Ordered by what costs the creator most to miss, not by what is newest:
 * money they have not signed off beats a brand waiting on an answer, which
 * beats calls they have not looked at. A lead that says "four calls open"
 * while a deal sits unapproved is cheerful and wrong.
 *
 * Everything here is something a brand brought to Nspiire — a call, an
 * interest, a deal. Nspiire does not go out and find brands for a creator, so
 * nothing here promises it does.
 *
 * On the voice: no "I". Where a sentence needs an actor it is Nspiire, and
 * most of them do not need one — a creator is owed what is true, not a
 * character telling them it. Said in the second person wherever the creator
 * is the one who acts, which is nearly everywhere.
 *
 * Pure, so the copy lives in one place and can be checked without a browser.
 */
export function needsYou(input: {
  firstName: string;
  /** Deals whose terms need approving, or re-approving after a change. */
  toSign: number;
  /** Brands who asked for this creator and are waiting on an answer. */
  toAnswer?: number;
  /** Open calls they have not answered yet. */
  callsOpen?: number;
  /** Calls they were picked for in the last week. News, not a task — which is
   *  why it is counted over a window rather than over all time: a permanent
   *  "you're in" would hijack this line forever. */
  justChosen?: number;
}): { lead: string; follow: string } {
  const { firstName, toSign, toAnswer = 0, callsOpen = 0, justChosen = 0 } = input;
  const n = (count: number, one: string, many: string) =>
    `${count} ${count === 1 ? one : many}`;

  if (toSign > 0) {
    return {
      lead: `Hi ${firstName}, ${n(toSign, "deal needs", "deals need")} your sign-off on the money.`,
      follow: "Have a look at the numbers before this goes any further.",
    };
  }

  // A brand asking for them outranks an open call: somebody came looking for
  // THIS creator, which is a better signal and a shorter-lived one.
  if (toAnswer > 0) {
    return {
      lead: `Hi ${firstName}, ${n(toAnswer, "brand", "brands")} asked to work with you.`,
      follow: "They can't reach you unless you say yes.",
    };
  }

  // Picked for a call. Nothing for them to do about it, but it is the best
  // thing that happened this week and leading with anything else would be odd.
  if (justChosen > 0) {
    return {
      lead:
        justChosen === 1
          ? `Hi ${firstName}, you got picked.`
          : `Hi ${firstName}, you got picked for ${n(justChosen, "call", "calls")}.`,
      follow: "The terms come to you before anything is agreed.",
    };
  }

  // A call is a brand that has already said what it wants and what it pays,
  // and is waiting for an answer.
  if (callsOpen > 0) {
    return {
      lead: `Hi ${firstName}, there ${callsOpen === 1 ? "is" : "are"} ${n(callsOpen, "call", "calls")} open.`,
      follow: "Brands saying what they want. You pick — Nspiire handles the rest.",
    };
  }

  return {
    lead: `Hi ${firstName}, nothing needs you right now.`,
    follow: "New campaign calls land in your feed the moment brands post them.",
  };
}
