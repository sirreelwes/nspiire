/**
 * The line a signed-in page opens with.
 *
 * What used to be here was IrisGreeting: a drawn portrait, the label
 * "Iris · your agent", and the page's opening line set beside them as
 * something she was saying. The character is gone — see
 * lib/creators/needsYou.ts — and what is left is the line itself, which is
 * the part a creator was ever reading.
 *
 * Deliberately thin. It exists so the four pages that open this way open at
 * the same size rather than each picking one, and for no other reason: there
 * is no slot here for a speaker, and nothing in the product should grow one
 * back by filling it.
 */
export function PageLead({ children }: { children: React.ReactNode }) {
  return <div className="text-xl leading-snug sm:text-2xl">{children}</div>;
}
