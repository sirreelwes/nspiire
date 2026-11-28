/**
 * What needs this creator, and in what order.
 *
 * This is the line every signed-in creator page opens with. It used to be
 * spoken by Iris, an agent with a face and a name; the character is gone and
 * the ranking is not, because the ranking was the part doing the work. A
 * creator who lands on this product has between two and six things that might
 * want them, and the only question that matters on arrival is which one.
 *
 * Ordered by what costs the creator most to miss, not by what is newest:
 * money they have not signed off beats words they have not read, which beats
 * brands they have not looked at. A lead that says "four new brands" while a
 * deal sits unapproved is cheerful and wrong.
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
  /** Brands found, not yet looked at. */
  toReview: number;
  /** Drafts written and waiting to be read. */
  toRead: number;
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
  /** The brand to lead with, when there is a shortlist to lead. */
  pick?: string | null;
}): { lead: string; follow: string } {
  const {
    firstName, toReview, toRead, toSign,
    toAnswer = 0, callsOpen = 0, justChosen = 0, pick = null,
  } = input;
  const n = (count: number, one: string, many: string) =>
    `${count} ${count === 1 ? one : many}`;

  if (toSign > 0) {
    return {
      lead: `Hi ${firstName}, ${n(toSign, "deal needs", "deals need")} your sign-off on the money.`,
      follow: "Have a look at the numbers before this goes any further.",
    };
  }

  // A brand asking for them outranks the shortlist: somebody came looking,
  // which is a better signal and a shorter-lived one.
  if (toAnswer > 0) {
    return {
      lead: `Hi ${firstName}, ${n(toAnswer, "brand", "brands")} asked to work with you.`,
      follow: "They can't reach you unless you say yes.",
    };
  }

  // Picked for a call. Nothing for them to do about it, but it is the best
  // thing that happened this week and leading with anything else would be odd.
  if (justChosen > 0 && toRead === 0) {
    return {
      lead:
        justChosen === 1
          ? `Hi ${firstName}, you got picked.`
          : `Hi ${firstName}, you got picked for ${n(justChosen, "call", "calls")}.`,
      follow: "The terms come to you before anything is agreed.",
    };
  }

  if (toRead > 0) {
    return {
      lead: `Hi ${firstName}, ${n(toRead, "email is", "emails are")} written and waiting for you.`,
      follow: "Change anything you like — nothing goes out but what you approve.",
    };
  }

  // Open calls outrank the shortlist. A call is a brand that has already said
  // what it wants and what it pays and is waiting for an answer; a shortlist
  // is a brand that has not been asked yet.
  if (callsOpen > 0) {
    return {
      lead: `Hi ${firstName}, there ${callsOpen === 1 ? "is" : "are"} ${n(callsOpen, "call", "calls")} open.`,
      follow: "Brands saying what they want. You pick — Nspiire handles the rest.",
    };
  }

  // A shortlist with a recommendation on it. Twelve brands and "which ones
  // look interesting?" is a spreadsheet; a manager says which one they'd do.
  if (toReview > 0) {
    return {
      lead: `Hi ${firstName}, there ${toReview === 1 ? "is" : "are"} ${n(toReview, "brand", "brands")} worth a look.`,
      follow:
        toReview === 1
          ? "Does it look interesting?"
          : pick
            ? `If you only do one, start with ${pick}.`
            : "Which ones look interesting?",
    };
  }

  return {
    lead: `Hi ${firstName}, nothing needs you right now.`,
    follow: "Nspiire keeps looking, and tells you when something is worth your time.",
  };
}
