import { formatMoney } from "@/lib/deals/terms";
import { lookupFloor, parseGuardrails } from "@/lib/deals/guardrails";

/**
 * Price matching: which calls a creator is shown.
 *
 * The brand says what it will pay for a post. The creator has already said
 * what they won't go under — `guardrails.floorRatesCents`, set at onboarding
 * and the same number the Negotiator's hard gate reads. A call reaches a
 * creator when the top of the brand's band reaches that floor. Everything
 * else in this file follows from that one sentence.
 *
 * Deliberately dumb and total, like checkDealGuardrails(): no model call, no
 * judgement, just comparisons on integers. It decides what a creator SEES, so
 * being clever here would mean work disappearing for reasons nobody can read
 * off the screen.
 *
 * Both sides can decline to say, and silence is never read as a low number:
 *
 *   - no band on the call   -> shown to every creator. A brand that leaves it
 *     blank is saying "ask me", not "pays nothing", and a blank band must not
 *     become a quiet way to publish into a feed nobody is shown.
 *   - no floor on the card  -> every call is shown. A creator who hasn't
 *     finished their profile gets the whole feed rather than an empty one.
 *
 * Both of those fail toward showing the work, which is the asymmetry that
 * matters: hiding a call a creator would have taken costs them the job, and
 * showing one they won't costs them a scroll.
 */

/** Per POST, in cents. Equal ends are a flat rate, not a range. */
export type PayBand = { minCents: number; maxCents: number };

/**
 * $1,000,000 a post. Not a judgement about what work is worth — a bound so a
 * brand who leans on the zero key writes a big number rather than one that
 * stops being an integer.
 */
export const MAX_POST_CENTS = 100_000_000;

function clean(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return Math.min(Math.round(value), MAX_POST_CENTS);
}

/**
 * Two typed-in numbers into a band.
 *
 * One number means a flat rate, because a brand who fills in one box has said
 * a price, not half of something. Reversed ends are swapped rather than
 * rejected: a brand who types the bigger number first has still told us the
 * band, and refusing their call over the order of two fields would be this
 * app being pedantic with somebody else's money.
 */
export function normalizeBand(
  min: number | null | undefined,
  max: number | null | undefined,
): PayBand | null {
  const lo = clean(min);
  const hi = clean(max);
  if (lo == null && hi == null) return null;
  const a = lo ?? (hi as number);
  const b = hi ?? (lo as number);
  return a <= b ? { minCents: a, maxCents: b } : { minCents: b, maxCents: a };
}

/**
 * The band as stored. Read through the same normaliser that wrote it, so a row
 * from before the cap — or one an operator edited by hand — still reads as a
 * band rather than throwing the feed off.
 */
export function payBand(call: {
  payMinCents: number | null;
  payMaxCents: number | null;
}): PayBand | null {
  return normalizeBand(call.payMinCents, call.payMaxCents);
}

/**
 * 40000 -> "400". The second half of a range, with the symbol already said.
 *
 * Both fraction bounds are set, not just the maximum: style "decimal" defaults
 * the minimum to 0, which printed $125.50 as "$125.5" — a missing cent on a
 * price somebody is deciding a job by. formatMoney() escapes this because
 * style "currency" sets the minimum to 2 for USD on its own.
 */
function dollars(cents: number): string {
  const places = cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(cents / 100);
}

/**
 * "$400–800 a post" · "$500 a post" · the brand's own old words · nothing.
 *
 * USD is assumed, as it is everywhere a call is concerned — a Call has no
 * currency column, and inventing one here would print a symbol nobody chose.
 *
 * `payRange` is the fallback and never the override: calls written before the
 * band have only words, and those words are still the best thing to show for
 * them. Nothing backfills the other way.
 */
export function payLine(call: {
  payMinCents: number | null;
  payMaxCents: number | null;
  payRange: string | null;
}): string | null {
  const parts = payParts(call);
  if (!parts) return null;
  return parts.unit ? `${parts.amount} ${parts.unit}` : parts.amount;
}

/**
 * The same figure as payLine(), split in two.
 *
 * The poster sets the amount large and the unit quiet underneath it, which one
 * string cannot express. One definition, two shapes — payLine() joins these
 * back rather than formatting money a second time somewhere else.
 *
 * A null `unit` means the amount is not a figure at all but the brand's own
 * old free-text words. There is no number to pull out of those, and a surface
 * that sets them like a price will set a sentence 30 pixels tall.
 */
export function payParts(call: {
  payMinCents: number | null;
  payMaxCents: number | null;
  payRange: string | null;
}): { amount: string; unit: string | null } | null {
  const band = payBand(call);
  if (!band) {
    const words = call.payRange?.trim();
    return words ? { amount: words, unit: null } : null;
  }
  if (band.minCents === band.maxCents) {
    return { amount: formatMoney(band.minCents), unit: "a post" };
  }
  return {
    amount: `$${dollars(band.minCents)}–${dollars(band.maxCents)}`,
    unit: "a post",
  };
}

/**
 * The floor this call has to clear, in cents. Null means the creator hasn't
 * named one.
 *
 * A call that names a format the creator prices is judged by THAT format's
 * floor — the same lookup checkDealGuardrails() does, so the number deciding
 * what a creator sees is the number deciding what their agent may accept. A
 * format they don't price is judged by the cheapest thing on their card: we
 * don't know what they'd charge for it, and the lowest floor is the reading
 * that hides the least.
 */
export function floorFor(
  guardrails: unknown,
  format: string | null | undefined,
): number | null {
  const g = parseGuardrails(guardrails);
  const floors = Object.values(g.floorRatesCents).filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0,
  );
  if (floors.length === 0) return null;

  if (format?.trim()) {
    const exact = lookupFloor(g, format);
    if (exact != null && exact > 0) return exact;
  }
  return Math.min(...floors);
}

/** The lowest number on the card — what to tell a creator their floor is. */
export function lowestFloor(guardrails: unknown): number | null {
  return floorFor(guardrails, null);
}

/**
 * Does this call reach what the creator will take?
 *
 * The TOP of the band is what is compared. A brand offering "$200–900" has
 * said it can go to 900, so a creator whose floor is 800 should see it and
 * decide; comparing the bottom would hide every call with a wide band from
 * everyone who could actually have taken it.
 */
export function reachesFloor(
  call: {
    payMinCents: number | null;
    payMaxCents: number | null;
    format: string | null;
  },
  guardrails: unknown,
): boolean {
  const band = payBand(call);
  if (!band) return true;
  const floor = floorFor(guardrails, call.format);
  if (floor == null) return true;
  return band.maxCents >= floor;
}

/** "$300 a post" — the creator's own floor, said back to them. */
export function floorLine(cents: number): string {
  return `${formatMoney(cents)} a post`;
}
