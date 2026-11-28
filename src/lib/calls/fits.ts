import { prisma } from "@/lib/prisma";
import { parseGuardrails } from "@/lib/deals/guardrails";
import { runCasting, CASTING_BATCH } from "@/lib/agents/casting";
import { hasClaude } from "@/lib/agents/claude";
import type { CallText, CreatorSignals } from "./fit";
import type { Ranked } from "./prominence";

/**
 * Stored fit judgements — the read on the way in, the write on the way out.
 *
 * The rule this module exists to keep: NO MODEL CALL ON THE WAY INTO THE FEED.
 * /creator/page.tsx carries maxDuration = 300 because a model call runs in a
 * server action there, and a creator opening the calls feed is not waiting on
 * anything of the kind. So the feed reads this table, renders whatever is in
 * it, and only then — after the response has gone out, via `after()` — asks
 * Casting about the pairs nothing has judged yet. The first load of a new call
 * is ordered by the word match; the next one is ordered properly.
 *
 * The pure half of this is lib/calls/fit.ts, which is where the ranking and
 * the staleness rule are tested. This half is the database and the agent.
 */

export interface StoredFit {
  score: number;
  rationale: string;
  basis: string;
}

/** This creator's judgements, by call id. One query per feed load. */
export async function fitsFor(creatorId: string): Promise<Map<string, StoredFit>> {
  const rows = await prisma.callFit.findMany({
    where: { creatorId },
    select: { callId: true, score: true, rationale: true, basis: true },
  });
  return new Map(
    rows.map((r) => [
      r.callId,
      { score: r.score, rationale: r.rationale, basis: r.basis },
    ]),
  );
}

/**
 * What the model is told about the creator, built in one place.
 *
 * The same values the basis is computed from, deliberately: anything shown to
 * Casting that the basis does not cover is something that can change without
 * the judgement being redone. There are no audience demographics in here
 * because there are none in the product — TikTok's Display API does not expose
 * them and this app refuses to guess at them.
 */
export function signalsFor(creator: {
  niche: string | null;
  voiceProfile: unknown;
  guardrails: unknown;
  audience: { platform: string; followerCount: number | null }[];
}): CreatorSignals {
  const voice = (creator.voiceProfile ?? {}) as { notes?: unknown };
  const guardrails = parseGuardrails(creator.guardrails);
  return {
    niche: creator.niche,
    makes: typeof voice.notes === "string" ? voice.notes : null,
    formats: guardrails.offeredFormats,
    audience: creator.audience,
  };
}

/**
 * Don't ask the same question twice in a minute.
 *
 * A run that fails — no API key on this environment, a refusal, a timeout —
 * writes nothing, so the next feed load finds the same unjudged pairs and
 * tries again. Without a floor, a creator reloading a broken feed is a model
 * call per reload. Per-process and lost on a cold start, which is the honest
 * limit of a guard with no queue behind it: it turns a hot loop into a trickle
 * rather than making the work exactly-once.
 */
const COOLDOWN_MS = 60_000;
const lastRun = new Map<string, number>();

export interface Unjudged {
  /**
   * The call, as the feed already has it. `Ranked` is in here only so the
   * caller can put the batch in the order the creator is most likely to look
   * in before the cap bites — see the feed's own sort.
   */
  call: CallText &
    Ranked & {
      id: string;
      brandAccount: { companyName: string };
    };
  basis: string;
}

/**
 * Judge the pairs the feed could not order, and store what comes back.
 *
 * Called from `after()`, so it must never throw into a response that has
 * already been sent and must never be the reason a page is slow. Everything
 * here is best-effort: a failure leaves the feed ordered by the word match,
 * which is what it was ordered by before any of this existed.
 */
export async function refreshFits(
  creator: {
    id: string;
    niche: string | null;
    voiceProfile: unknown;
    guardrails: unknown;
    audience: { platform: string; followerCount: number | null }[];
  },
  unjudged: Unjudged[],
): Promise<void> {
  if (unjudged.length === 0 || !hasClaude()) return;

  const since = lastRun.get(creator.id);
  if (since != null && Date.now() - since < COOLDOWN_MS) return;
  lastRun.set(creator.id, Date.now());

  const batch = unjudged.slice(0, CASTING_BATCH);
  const signals = signalsFor(creator);
  const guardrails = parseGuardrails(creator.guardrails);

  try {
    const result = await runCasting({
      creator: {
        niche: signals.niche,
        makes: signals.makes,
        formats: signals.formats,
        doNotWorkWith: guardrails.doNotWorkWith,
        platforms: signals.audience.map((a) => ({
          platform: a.platform,
          followers: a.followerCount,
        })),
      },
      calls: batch.map(({ call }) => ({
        id: call.id,
        brand: call.brandAccount.companyName,
        title: call.title,
        looking: call.looking,
        format: call.format,
        deliverables: call.deliverables,
        vibe: call.vibe,
      })),
    });

    // The basis is recomputed from the row that was sent rather than taken
    // from the agent's answer, so what is stored is what was actually judged.
    const bases = new Map(batch.map(({ call, basis }) => [call.id, basis]));

    for (const fit of result.output) {
      const basis = bases.get(fit.callId);
      if (!basis) continue;
      const data = { score: fit.score, rationale: fit.reason, basis, scoredAt: new Date() };
      await prisma.callFit.upsert({
        where: { callId_creatorId: { callId: fit.callId, creatorId: creator.id } },
        // An upsert rather than a create, because the row may exist and be
        // stale: a re-score is the same pair with a new basis, never a second
        // row for it.
        update: data,
        create: { callId: fit.callId, creatorId: creator.id, ...data },
      });
    }
  } catch (err) {
    // Logged, never thrown. The response has already gone out, and a feed that
    // rendered is not a failed request.
    console.error("[fits] scoring failed", err);
  }
}
