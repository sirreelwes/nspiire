import { proposeTerms, type TermsAdvice } from "./advisor";
import { parseGuardrails } from "./guardrails";
import { parseMetrics } from "@/lib/creators/metrics";
import { followerBand } from "./stateMachine";

/**
 * The opening price on a new deal — a creator picked on a call, or a brand's
 * interest the creator accepted. One function, so every deal opens on the same
 * arithmetic however it was born.
 *
 * Not a model call — proposeTerms is deterministic arithmetic over closed-deal
 * benchmarks, the rate card and engagement. Safe to run while rendering a list.
 */
export async function adviseOpeningTerms(
  // Prisma client; typed loosely for the same reason stateMachine does it —
  // this module must typecheck before `prisma generate` has run.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  input: {
    creator: { niche: string | null; rateCard: unknown; guardrails: unknown };
    social?: { platform: string; followerCount: number | null; metrics: unknown } | null;
    format: string;
  },
): Promise<TermsAdvice> {
  const guardrails = parseGuardrails(input.creator.guardrails);
  const metrics = parseMetrics(input.social?.metrics);

  // Matched exactly the way writeBenchmark() records them on PAID.
  const benchmarks = input.social
    ? await db.termsBenchmark.findMany({
        where: {
          niche: input.creator.niche ?? "unknown",
          platform: input.social.platform,
          followerBand: followerBand(input.social.followerCount ?? 0),
        },
        select: { amountCents: true, format: true },
      })
    : [];

  return proposeTerms({
    format: input.format,
    rateCard: (input.creator.rateCard ?? {}) as Record<string, number>,
    floorRates: guardrails.floorRatesCents,
    metrics,
    benchmarks,
    followerCount: input.social?.followerCount ?? null,
  });
}

/** The usage and exclusivity to open with — straight from guardrails. */
export function windowsFor(creatorGuardrails: unknown) {
  const g = parseGuardrails(creatorGuardrails);
  return { usageDays: g.maxUsageDays, exclusivityDays: g.maxExclusivityDays };
}
