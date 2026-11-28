import { formatMoney } from "@/lib/deals/terms";
import { lookupFloor, parseGuardrails } from "@/lib/deals/guardrails";
import {
  MAX_POST_CENTS,
  type PayBand,
  type PayByPlatform,
  normalizeBand,
  parsePayByPlatform,
  payBand,
  payForPlatforms,
} from "@/lib/calls/band";
import type { Platform } from "@/lib/creators/onboarding";

/* The band arithmetic lives in ./band.ts, which imports nothing at runtime so
   that it can be tested without a bundler. Re-exported here because this is
   the module the app has always asked for a price from, and moving a file
   should not move anybody's import. */
export { MAX_POST_CENTS, normalizeBand, payBand };
export type { PayBand, PayByPlatform };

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
 * payParts() for a creator answering on particular platforms.
 *
 * Same two shapes as payParts(), over the rolled-up band: one post reads "a
 * post" and several read "for both posts" or "across 3 posts", because a
 * creator looking at a doubled figure has to be able to see WHY it doubled.
 * Saying "$2,000 a post" at somebody who is being asked for two posts is the
 * one wrong sentence this function could produce.
 *
 * payRange is still the fallback for the calls that only ever had words, and
 * words cannot be rolled up — a brand's "$400-800 a video" says nothing about
 * what two videos cost, so a multi-platform selection on one of those old
 * calls shows the words and no arithmetic.
 */
export function payPartsForPlatforms(
  call: {
    payMinCents: number | null;
    payMaxCents: number | null;
    payRange: string | null;
  },
  pay: PayByPlatform,
  platforms: Platform[],
): { amount: string; unit: string | null } | null {
  const band = payForPlatforms(pay, payBand(call), platforms);
  if (!band) {
    const words = call.payRange?.trim();
    return words ? { amount: words, unit: null } : null;
  }
  const posts = new Set(platforms).size;
  const unit =
    posts <= 1
      ? "a post"
      : posts === 2
        ? "for both posts"
        : "across " + posts + " posts";
  if (band.minCents === band.maxCents) {
    return { amount: formatMoney(band.minCents), unit };
  }
  return {
    amount: "$" + dollars(band.minCents) + "\u2013" + dollars(band.maxCents),
    unit,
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
    payByPlatform?: unknown;
  },
  guardrails: unknown,
): boolean {
  const floor = floorFor(guardrails, call.format);
  if (floor == null) return true;

  // The best this call pays ANYWHERE, since a creator only has to clear one
  // platform to answer it. A campaign paying $300 on Instagram and $900 on
  // TikTok must not be hidden from a creator with an $800 floor and a TikTok
  // audience: here the call-wide band is a fallback, never a ceiling.
  const bands = [
    payBand(call),
    ...Object.values(parsePayByPlatform(call.payByPlatform)),
  ].filter((b): b is PayBand => b != null);
  if (bands.length === 0) return true;
  return Math.max(...bands.map((b) => b.maxCents)) >= floor;
}

/** "$300 a post" — the creator's own floor, said back to them. */
export function floorLine(cents: number): string {
  return `${formatMoney(cents)} a post`;
}
