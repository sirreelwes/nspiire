import { z } from "zod";
import { askStructured } from "./claude";
import type { AgentResult } from "./types";

/**
 * Casting — reads an open call and says who it is for.
 *
 * Scout works outward: given a creator, go and find brands. Casting works
 * inward on demand that already exists: given a creator and the calls brands
 * have written, how close is each one to what this person actually makes. It
 * is the judgement the feed used to make by looking for a shared word, which
 * misses a skincare call for a beauty creator and matches a "beauty sleep"
 * mattress call that is nothing to do with them.
 *
 * What it is NOT allowed to touch is the money. It never sees the pay band and
 * never returns a number about one: what it pays is the brand's own figure and
 * the creator's floor compares against it in code (reachesFloor()), for the
 * reasons lib/deals/advisor.ts sets out at length. Casting answers "is this
 * theirs", which is a judgement, and leaves "what is it worth", which is not.
 *
 * Unlike Scout there is no approval gate, because nothing leaves the building:
 * a run writes CallFit rows, which order one creator's own feed. No brand is
 * told, no email is drafted, nothing is hidden from the feed either way. The
 * cost of being wrong is one scroll, which is why it can run unattended.
 */

export const CallFitSchema = z.object({
  /** The call this is about — one of the ids that was sent, never a new one. */
  callId: z.string(),
  /** 0–1, the same scale as Scout's fitScore. */
  score: z.number().min(0).max(1),
  /**
   * Why, in one line the creator would find useful. Shown to them when they
   * open the card, so it is addressed to them and not to the operator.
   */
  reason: z.string(),
});
export type CallFitJudgement = z.infer<typeof CallFitSchema>;

const CastingOutputSchema = z.object({ fits: z.array(CallFitSchema) });

export interface CastingInput {
  creator: {
    niche: string | null;
    /** Their own words about what they make — voiceProfile.notes. */
    makes: string | null;
    /** The formats they offer, from guardrails. */
    formats: string[];
    /** Categories and brands they refuse. Re-checked in code below. */
    doNotWorkWith: string[];
    platforms: { platform: string; followers: number | null }[];
  };
  calls: {
    id: string;
    brand: string;
    title: string;
    looking: string;
    format: string | null;
    deliverables: string | null;
    vibe: string | null;
  }[];
}

/**
 * How many calls one run judges.
 *
 * The feed shows four at a time and a creator sees a few dozen calls in a
 * month, so this is not a batching problem to solve — it is a ceiling so one
 * page load can never turn into an unbounded prompt. Everything past it is
 * judged on the next load, and until then it is ordered by the word match.
 */
export const CASTING_BATCH = 12;

/** A rationale is a line, not a paragraph. Cut here as well as asked for. */
const MAX_REASON = 220;

const SYSTEM = `You are Casting, the matching agent for Nspiire, an AI manager for social media creators.

You are given one creator and a list of open calls that brands have written. For each call, judge how close it is to what this creator ACTUALLY MAKES, and say why in one line.

What fit means here:
- Subject. The call's product and the creator's work are the same world. Judge the world, not the word: a creator whose niche is "beauty" fits a call looking for "skincare creators" or "clean girl makeup", and does not fit a mattress brand that happens to say "beauty sleep".
- Format. A call wanting a dedicated video from a creator who only offers stories is a worse fit, however well the subject matches.
- Size. A call looking for an audience far above or far below this creator's is a worse fit. You are told their follower counts.

Rules:
- Score every call you are given, and no others. Use the exact ids you were sent.
- The do-not-work-with list is absolute: score those at 0 and say so plainly.
- Reserve above 0.8 for a call you would tell this creator to open first. Use the bottom of the range: most calls are not for most creators, and a list where everything scores 0.7 orders nothing.
- "reason" is one line, addressed to the creator, under 25 words, plain. Say what in their work this call wants — "they want daylight skincare routines, which is most of your grid". Never praise them, never pitch, never mention a score or a percentage.
- Never mention pay, rates, budgets or what a call is worth. You are not shown those and they are not what you are judging.
- If a call is too vague to judge, score it low and say it does not say enough. Do not invent a reason to like it.`;

export async function runCasting(
  input: CastingInput,
): Promise<AgentResult<CallFitJudgement[]>> {
  const asked = input.calls.slice(0, CASTING_BATCH);
  if (asked.length === 0) return { agent: "casting", output: [] };

  const user = JSON.stringify({
    creator: {
      niche: input.creator.niche,
      makes: input.creator.makes,
      offeredFormats: input.creator.formats,
      doNotWorkWith: input.creator.doNotWorkWith,
      platforms: input.creator.platforms,
    },
    calls: asked,
  });

  let parsed;
  try {
    // Medium rather than Scout's high. Scout is inventing a shortlist out of
    // what it knows about the world; this is a dozen short judgements about
    // text it was handed, and it runs on every feed load that finds something
    // unjudged.
    parsed = await askStructured(SYSTEM, user, CastingOutputSchema, {
      effort: "medium",
    });
  } catch (err) {
    return {
      agent: "casting",
      output: [],
      escalation: {
        reason: err instanceof Error ? err.message : "Casting failed",
      },
    };
  }

  // The ids are narrowed to the ones that were sent, not trusted. A judgement
  // about a call that was not asked about would be written against whatever
  // row that id names — another brand's call, in another creator's feed.
  const wanted = new Map(asked.map((c) => [c.id, c]));
  const blocked = input.creator.doNotWorkWith
    .map((b) => b.trim().toLowerCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const clean: CallFitJudgement[] = [];
  for (const fit of parsed.fits) {
    const call = wanted.get(fit.callId);
    if (!call || seen.has(fit.callId)) continue;
    seen.add(fit.callId);

    // The guardrail in code as well as in the prompt, on Scout's reasoning: a
    // model told not to recommend a blocked brand mostly won't, and "mostly"
    // is not a guardrail. Matched on the company name only — the call's own
    // words are a paragraph of prose, and "no alcohol" would knock out a call
    // that mentions a cocktail in passing.
    const name = call.brand.trim().toLowerCase();
    const refused = blocked.some((b) => name.includes(b));

    clean.push({
      callId: fit.callId,
      score: refused ? 0 : Math.min(1, Math.max(0, fit.score)),
      reason: refused
        ? `You've said you don't work with ${call.brand}.`
        : fit.reason.trim().slice(0, MAX_REASON),
    });
  }

  return { agent: "casting", output: clean };
}
