import type { PublishedDocument } from "./documents";

/**
 * Which of the documents a form was meant to cover were actually agreed to.
 *
 * Lives here rather than beside <Agree> in components/Agree.tsx for one
 * concrete reason: `node --test` strips types but not JSX, so logic in a .tsx
 * cannot be tested without a build step — and the codebase's bargain
 * everywhere else (lib/money/funding.ts, lib/calls/band.ts) is that the code
 * deciding something consequential runs through the real source with nothing
 * in between. Reading consent off a form is exactly that kind of code.
 *
 * The wire format is a single `agree` field per box, whose value lists the
 * documents that box covers. An unticked checkbox submits nothing at all, so a
 * form that lost its box yields "agreed to nothing" — the only safe direction
 * for this to fail in.
 *
 * Intersecting with `expected` is what stops a hand-crafted POST widening what
 * gets recorded: a value naming a document the caller never asked about is
 * dropped rather than written down as consent.
 */
export function agreedIn(
  form: FormData,
  expected: PublishedDocument[],
): PublishedDocument[] {
  const ticked = new Set(
    form
      .getAll("agree")
      .flatMap((v) => (typeof v === "string" ? v.split(",") : []))
      .map((s) => s.trim())
      .filter(Boolean),
  );
  // Caller's order, not the form's, so a length check against `expected` is a
  // sound test of "agreed to all of it" — which is how every gate decides.
  return expected.filter((id) => ticked.has(id));
}
