import { z } from "zod";

/**
 * Shared agent contracts — blueprint §4.
 * Specialist agents never act outside guardrails; anything outside bounds
 * escalates to a human approval gate.
 */

export const GuardrailsSchema = z.object({
  // Minimum acceptable rate per deliverable format, in cents
  floorRatesCents: z.record(z.string(), z.number()).default({}),
  // Max usage-rights window the agent may accept without approval (days)
  maxUsageDays: z.number().default(30),
  // Max exclusivity window agent may accept without approval (days)
  maxExclusivityDays: z.number().default(0),
  // Categories/brands the creator refuses to work with
  doNotWorkWith: z.array(z.string()).default([]),
  // Deliverable formats the creator offers
  offeredFormats: z.array(z.string()).default([]),
});
export type Guardrails = z.infer<typeof GuardrailsSchema>;

export const ApprovalPolicySchema = z.object({
  // Blueprint defaults: all true. Creator can loosen as trust builds.
  gateOutsideGuardrails: z.boolean().default(true), // cannot be disabled
  gateContractSend: z.boolean().default(true),
  gateMoney: z.boolean().default(true), // cannot be disabled
});
export type ApprovalPolicy = z.infer<typeof ApprovalPolicySchema>;

/**
 * The model-backed helpers that remain. Casting judges how well a creator on
 * the roster fits a brand's call — a search inside Nspiire. The agents that
 * searched the web for brands, pitched them and negotiated with them (Scout,
 * Pitch, Negotiator, Counsel, Books) were removed when Nspiire became a place
 * brands bring their campaigns to.
 */
export type AgentName = "casting";

export interface AgentResult<T> {
  agent: AgentName;
  /** What the agent wants to do next */
  output: T;
  /** If set, a human must approve before anything proceeds */
  needsApproval?: { gate: string; reason: string };
  /** Escalation: agent hit a situation outside its competence/guardrails */
  escalation?: { reason: string };
}
