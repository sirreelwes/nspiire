# Nspiire

A place brands bring their campaigns to, looking for creators to collaborate with. Brands post campaign calls — what they want, what they pay, the audience they need — and creators find them and put themselves forward; brands can also search the creator roster inside Nspiire and ask for someone. When a brand picks a creator, Nspiire runs the deal: terms priced from accumulated deal data, funding held at Stripe, content review and payout.

Nspiire does not search the web for brands or pitch brands on a creator's behalf. That earlier model (Scout, Pitch, Negotiator, Counsel, Books, `Opportunity`) was removed on 29 November 2026.

Full product blueprint lives in the Claude project ("Nspiire" → blueprint.md).

## Stack

- Next.js (App Router, TS, Tailwind) — deployed on Vercel
- Postgres + Prisma
- Claude API (`@anthropic-ai/sdk`) for Casting, which scores how well a creator fits a call
- Stripe for funding and payouts (see `stripe-runbook.md`)
- E-sign vendor TBD

## Layout

```
prisma/schema.prisma        core data model (Creator, Brand, BrandAccount, Call,
                            CallApplication, BrandInterest, Deal, Funding,
                            Submission, TermsBenchmark…)
src/lib/deals/stateMachine.ts   validated + logged deal transitions; PAID
                                auto-writes anonymized TermsBenchmark rows
src/lib/agents/
  types.ts                  guardrails, approval policy, shared contracts
  claude.ts                 Claude client helper
  casting.ts                scores a creator's fit to open calls (orders their feed)
src/lib/calls/              calls: pay bands, matching, posters, public feed
```

## Hard rules baked in

- Every deal state change goes through `transition()` and is logged — that log trains the deal-terms advisor.
- Nothing accepts terms outside guardrails automatically; `gateOutsideGuardrails` and `gateMoney` cannot be disabled.
- Contracts never send without human sign-off.
- MVP never holds funds (money-transmitter risk).

## Dev

```bash
npm install
cp .env.example .env   # DATABASE_URL, ANTHROPIC_API_KEY
npx prisma generate
npm run dev
```
