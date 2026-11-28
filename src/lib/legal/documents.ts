/**
 * The legal documents, versioned, with the hash of what each version says.
 *
 * This is half of the answer to a problem the product had until today: there
 * was no acceptance record of any kind — no `termsAcceptedAt`, no version,
 * nothing — so every clause was unenforceable. A `LegalAcceptance` row is the
 * other half. See legal/compliance.md § 9.
 *
 * Why a hash and not just a version: "they accepted v3" is worth very little
 * if v3's text can be edited afterwards. The hash pins the words. The snapshot
 * under ./text/ is the words themselves, committed, so a dispute years later
 * is settled by reading a file rather than by trusting a date.
 *
 * NOTHING HERE READS THE FILESYSTEM. The hashes are literals and the snapshots
 * are only opened by ./documents.test.ts, which recomputes them and fails if
 * either side has drifted. That keeps this module free of `fs` — safe to
 * import from a server action or a page without fighting the bundler — and
 * puts the drift check where a check belongs.
 *
 * Bumping a version is a DELIBERATE ACT, the same way adding a field to
 * DealTermsSchema is a decision about materiality (see
 * lib/deals/terms.ts:termsFingerprint). Change the page, re-snapshot, bump the
 * version, update the hash. The test will tell you if you did three of the
 * four. What it cannot tell you is that you edited the page and bumped
 * nothing — that one is yours to remember, and it is why these live next to
 * each other.
 */

/** Documents that actually exist and can therefore be accepted. */
export type PublishedDocument =
  | "CREATOR_TERMS"
  | "PRIVACY_POLICY"
  | "PAYMENT_AGENCY";

export type DocumentRecord = {
  /** Mirrors LegalDocument in prisma/schema.prisma. */
  readonly version: string;
  /** SHA-256 of ./text/<snapshot>, hex. */
  readonly textHash: string;
  readonly snapshot: string;
  /** What to call it when asking somebody to agree to it. */
  readonly title: string;
  /** Where a person can read it before they tick the box. */
  readonly href: string;
};

export const DOCUMENTS: Record<PublishedDocument, DocumentRecord> = {
  CREATOR_TERMS: {
    version: "2026-11-28",
    textHash:
      "47da096b4ade99d7c42850e248c507a7e74f5dcae172569834248d628f3531df",
    snapshot: "creator-terms-2026-11-28.txt",
    title: "Terms of Service",
    href: "/terms",
  },

  PRIVACY_POLICY: {
    version: "2026-11-28",
    textHash:
      "a4631d0e48f9b999a4710196135f84254bfbc9edc461926f0ce0ecfdf5cd5daa",
    snapshot: "privacy-policy-2026-11-28.txt",
    title: "Privacy Policy",
    href: "/privacy",
  },

  /**
   * The Payments section of the terms, on its own.
   *
   * Recorded a SECOND time, separately, at payout setup — which is both
   * belt-and-braces and the point. The agent-of-payee exemption in state
   * money transmitter law turns on the payee's own written appointment of the
   * agent, so the moment that appointment becomes operative is the moment
   * worth having a discrete record of. A row saying "accepted the terms, which
   * contained an agency clause" is a weaker fact than a row saying "was shown
   * the agency clause and agreed to it, on the day they set up getting paid".
   */
  PAYMENT_AGENCY: {
    version: "2026-11-28",
    textHash:
      "119cad86dd36b398c2c34c74f220c6091d6bb1236aaa7709619ee4da51334469",
    snapshot: "payment-agency-2026-11-28.txt",
    title: "Nspiire collecting a brand's payment for you",
    href: "/terms#payments",
  },
};

/**
 * Documents in the enum that have no text yet, and why.
 *
 * Here rather than absent so the gap is visible in code review instead of
 * being discovered when somebody tries to record one. Both are blocked on a
 * page existing, not on this module.
 */
export const UNPUBLISHED = {
  /** legal/brand-terms.md is the draft. Brands accept nothing today. */
  BRAND_TERMS: "no brand-facing terms page exists",
  /** BILLING_OPEN is false; there is no checkout to consent at. */
  MEMBERSHIP_AUTORENEWAL: "membership billing is not open",
} as const;

export function documentFor(id: PublishedDocument): DocumentRecord {
  return DOCUMENTS[id];
}

/** Every published document, for a form that asks about all of them at once. */
export function publishedDocuments(): PublishedDocument[] {
  return Object.keys(DOCUMENTS) as PublishedDocument[];
}

/**
 * Superseded versions whose text we still keep.
 *
 * The promise this module makes is that a dispute years from now is settled by
 * reading a file rather than by trusting a date — and that promise is void if
 * a version's text is deleted the moment it stops being current. An
 * acceptance row stores the hash it was taken against, so the text behind
 * every hash anyone ever accepted has to remain findable.
 *
 * Git would technically hold it either way. That is not the same thing: "check
 * out a commit from two years ago" is not an answer you want to give a
 * regulator, and it is not an answer at all if the question is which of two
 * texts a particular person agreed to.
 *
 * Listed rather than merely present, so ./documents.test.ts can tell a file
 * kept on purpose from one left behind by accident.
 */
export const ARCHIVED_SNAPSHOTS: readonly string[] = [
  // Superseded 2026-11-28, when the policy began describing the acceptance
  // records this module creates.
  "privacy-policy-2026-08-31.txt",
];
