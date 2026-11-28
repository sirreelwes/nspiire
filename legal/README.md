# legal/

Drafts and a register. Written 28 November 2026 against the code as it stands.
**None of it has been reviewed by a lawyer, and I am not one.**

| File | What it is |
| --- | --- |
| [compliance.md](./compliance.md) | **Start here.** What the code does with money, where that lands you, what to fix and in what order. |
| [campaign-agreement.md](./campaign-agreement.md) | The per-deal contract, brand ↔ creator. Merge fields map to `DealTerms` and `dealSplit()`. |
| [creator-terms.md](./creator-terms.md) | The money clauses for the creator side, including the agency appointment the money-transmitter analysis rests on. |
| [brand-terms.md](./brand-terms.md) | The brand side. There is no brand-facing terms document today at all. |

Two gates before live money: a payments-counsel memo on the agent-of-payee
exemption, and an acceptance record so that any of these documents binds
anyone. Both are [compliance.md](./compliance.md).

One thing is live and wrong right now: the Payments section of
`src/app/terms/page.tsx` says Nspiire does not hold, receive or transmit the
creator's money. Under the funding design, it does.
