import type { AgentResult } from "./types";

/**
 * Books — invoicing, payment tracking, chasing (blueprint §4).
 *
 * SUPERSEDED, and left here because the agent contract still names it. The
 * money does not work the way this file assumes.
 *
 * What changed (2026-11-27): invoice-after-the-post was dropped. A creator who
 * has filmed, edited, revised and posted before anyone owes them anything
 * carries all of the risk and has none of the leverage, and "we'll chase it
 * for you" is the weakest promise in the product. Brands now fund a deal
 * BEFORE the creator makes anything, and the money is released when the post
 * is verified. There is nothing to invoice and nothing to chase.
 *
 * CardPointe was also wrong for this and is not being used. It is a gateway:
 * it processes cards for one merchant, cannot hold a payment on behalf of a
 * third party, and cannot onboard individual creators as payees. Building on
 * it would have meant Nspiire collecting into its own account and paying
 * creators out of it — which is holding funds, the exact thing §8 forbids.
 *
 * The real implementation:
 *   lib/money/funding.ts   the rules, pure and tested
 *   lib/money/stripe.ts    the only caller of Stripe
 *   app/deals/money.ts     the operator actions that move it
 *
 * Still true, and now enforced in those files: nothing here holds funds
 * (Stripe does), and every money action is operator-gated because gateMoney
 * cannot be disabled.
 */

export interface BooksInput {
  action: "create-invoice" | "chase-overdue" | "record-payment";
  deal: { id: string; brandName: string };
  invoice?: { amountCents: number; currency: string; dueAt?: string };
  paymentRef?: Record<string, unknown>; // CardPointe txn/ACH reference
}

export interface BooksOutput {
  action: BooksInput["action"];
  payload: Record<string, unknown>;
}

export async function runBooks(
  input: BooksInput
): Promise<AgentResult<BooksOutput>> {
  // Deterministic scaffolding, and it stays that way: the money moved out of
  // this agent and into lib/money/* with a human on every button. Nothing
  // calls runBooks().
  //
  // Deliberately NOT deleted — "books" is one of the five agents named in the
  // blueprint and in AgentResult, so removing the file is a change to that
  // contract rather than a cleanup.
  return {
    agent: "books",
    output: { action: input.action, payload: { ...input } },
    needsApproval: {
      gate: "money",
      reason: "All money actions require human approval",
    },
  };
}
