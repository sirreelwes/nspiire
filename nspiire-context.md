# Nspiire — context

Written 26 November 2026. A snapshot of the product as the code actually stands,
plus the two decks built from it and the things worth knowing before handing
either to anyone.

Everything in the "How it works" sections was read out of this repo, not
remembered. Where something is uncertain or came from an earlier session it says
so. **[Coverage](#what-this-file-does-not-cover)** at the bottom lists what was
never opened.

> **29 November 2026 — the model changed.** Nspiire no longer searches the web
> for brands and pitches them on a creator's behalf. It is a place **brands
> bring their campaigns to**, looking for creators to work with. Brands post
> calls; creators find them and raise a hand; brands can also search the roster
> inside Nspiire and ask for a creator. Scout, Pitch, Negotiator, Counsel,
> Books and the orchestrator were deleted, along with `Opportunity`, `Contact`,
> `Brand.sponsorSignals`, `/deals/new` and the deals that came out of the old
> pipeline (`scripts/ensure-schema.cjs`). A deal is now only ever born from a
> chosen hand on a call or an accepted brand interest. Sections below have been
> corrected where that change made them wrong; anything else written about
> Iris or the landing page predates later sessions too.

---

## 1. The product in one page

Nspiire is a place brands bring their campaigns to, looking for creators to
collaborate with. A brand posts a call — what it wants, what it pays, the
audience it needs — and creators find it and put themselves forward. Brands can
also search the creator roster inside Nspiire and ask for someone directly.
When a brand picks a creator, Nspiire runs the deal: terms priced from
accumulated deal data, funding held at Stripe, content review, and payout.

The agent has a name and a face: **Iris**. She is deliberately illustrated rather
than photographed, so nobody believes a person in an office is reading their
deals (`src/components/Iris.tsx` explains this in a comment).

The promise, in the product's own words from the landing page:

> Iris finds the brands, writes the pitch, holds the line on your rate, and reads
> every contract. You approve every word before it goes, and nothing moves
> without you.

The tagline is **"This is a big deal."**

Legal entity on the footer: VerMar Design LLC.

---

## 2. Three doors

| Audience | Entry | Lands on |
|---|---|---|
| Creators | `/creator/login`, or an invite link → `/creator/set-password` | `/creator` |
| Brands | `/brand/apply` (public registration) | `/brand` |
| Managers & labels | `/music` (same account model, `kind: MUSIC`) | `/brand` |
| Operator (you) | `/login` — bookmarked, deliberately **not** linked from the marketing page | `/dashboard`, `/deals`, `/creators`, `/brands`, `/calls` |

The operator console used to be linked from the home page, which gave a
one-person internal login equal billing with the product and told every visitor
where the back door was. It was removed for that reason.

### Full route list

```
/                        marketing
/campaigns, /campaigns/[id]  public campaign calls ("Get Nspiired" lands here)
/creator                 creator home (deals, calls picked for, inbound, roster toggle)
/creator/login
/creator/set-password    invite acceptance, single-use token, 7-day expiry
/creator/calls           the open-calls feed
/creator/calls/[id]
/brand                   brand/manager account home
/brand/apply             interest-list registration
/brand/login
/brand/roster            the creator roster (membership-gated)
/brand/calls             their calls
/brand/calls/new         the composer
/brand/calls/[id]        one call + the hands that went up
/music                   managers' and labels' door
/login                   operator
/dashboard               operator
/deals, /deals/[id]
/creators, /creators/invite, /creators/[id]
/brands                  operator: the interest list and membership decisions
/calls                   operator: the review queue for pending calls
/onboarding              operator: full creator onboarding form
/terms, /privacy
/api/tiktok/{connect,callback,sync}
```

---

## 3. Data model

`prisma/schema.prisma`, Postgres via Prisma. 576 lines. The shape:

**Creator side**

- **Creator** — `niche`, `guardrails` (Json), `rateCard` (Json), `voiceProfile`
  (Json), `approvalPolicy` (Json), `listedOnRoster`, `passwordHash`,
  `inviteToken` + `inviteTokenExpiresAt`
- **SocialAccount** — `platform`, `handle`, `followerCount`, `metrics` (Json),
  OAuth token fields, `lastSyncedAt`. Unique on `[platform, handle]`
- **Platform** enum — INSTAGRAM, TIKTOK, YOUTUBE, X, FACEBOOK, SNAPCHAT, TWITCH, OTHER

**Brands**

- **Brand** — `name` (unique), `category`, `summary`, `relationshipNotes`, and
  the brand's own mark and colours (`logoSvg`, `theme*`). A company Nspiire
  knows about; a `BrandAccount` is the login that may claim one.
- *(Removed 29 Nov: `Opportunity`, `OpportunityStatus`, `Contact`,
  `Brand.sponsorSignals` — the old web-sourcing pipeline.)*

**Deals**

- **Deal** — `state`, `terms` (Json), `termsApprovedAt`,
  `termsApprovedFingerprint`, `creatorTermsNote`. Born only from a chosen
  `CallApplication` or an accepted `BrandInterest` (`fromApplication` /
  `fromInterest`)
- **DealTransition** — append-only log: `fromState`, `toState`, `actor`,
  `termsSnapshot`, `note`
- **Interaction** — `channel`, `direction`, `actor`, `subject`, `body`, `approval`
- **Contract** — `version`, `templateId`, `terms`, `fileUrl`, `riskFlags`, `sentAt`, `signedAt`
- **Deliverable** — `format`, `dueAt`, `postedUrl`, `disclosure`
- **Invoice** — `amountCents`, `status`, `paymentRefs`, `dueAt`, `paidAt`
- **TermsBenchmark** — the moat: `niche`, `platform`, `followerBand`, `format`,
  `usageRights`, `exclusivity`, `amountCents`, `closedAt`. Anonymised

**Brand accounts and the two-sided surfaces**

- **BrandAccount** — `companyName`, `contactName`, `email`, `website`,
  `lookingFor`, `budgetRange`, `timing`, `kind` (BRAND | MUSIC),
  `membership`, `decidedAt`/`decidedBy`/`decisionNote`
- **MembershipStatus** — PENDING, ACTIVE, DECLINED, CANCELLED
- **SoundBrief** — a song: `artistName`, `trackUrl`, `mood`, `lookingFor`,
  `postingWindow`, `videosWanted`, `budgetRange`, `releaseDate`
- **BrandInterest** — a brand asking for one creator. `note`, optional `briefId`,
  `status`. Unique on `[brandAccountId, creatorId]`
- **InterestStatus** — SENT, ACCEPTED, DECLINED
- **Call** — `title`, `looking`, `format`, `deliverables`, `payRange`,
  `postingWindow`, `spots`, `vibe`, `status`, `closesAt`, `reviewNote`
- **CallStatus** — PENDING, OPEN, CLOSED, DECLINED
- **CallApplication** — a raised hand. `note`, `status`. Unique on `[callId, creatorId]`
- **ApplicationStatus** — RAISED, CHOSEN, PASSED, WITHDRAWN
- **SignupAttempt** — `ipHash`, `outcome`. Bot and rate-limit bookkeeping

---

## 4. The agents

`src/lib/agents/`. What is left is one model-backed helper and the shared
types:

| Agent | File | Job |
|---|---|---|
| Casting | `casting.ts` | Reads open calls against a creator and scores fit (`CallFit` rows), ordering that creator's own feed. A search inside Nspiire — nothing leaves the building, no brand is told |

`claude.ts` is the Claude API helper (`ask` and `askStructured`).
`types.ts` holds the guardrail and approval-policy schemas and `AgentResult`.

Scout (web brand discovery), Pitch (outreach drafting), Negotiator, Counsel,
Books and the orchestrator were deleted on 29 November 2026. The operator's
own invitation list for brands is `/outreach` (`src/lib/outreach/`), which
brings brands onto Nspiire to post campaigns; it is not a creator's pitch.

---

## 5. The hard rules

From `README.md` and enforced in code:

1. **Every deal state change goes through `transition()` and is logged.** That
   append-only `DealTransition` log is the training data for the terms advisor.
2. **Nothing accepts terms outside guardrails automatically.**
   `gateOutsideGuardrails` and `gateMoney` cannot be disabled.
3. **Contracts never send without human sign-off.**
4. **The MVP never holds funds** — money-transmitter risk.

---

## 6. Deal lifecycle

`src/lib/deals/stateMachine.ts`. Eleven states. A Deal is born at `PITCHED`,
when an operator converts a chosen hand on a call or an accepted brand
interest (`src/app/dashboard/actions.ts`).

```
PITCHED ──→ NEGOTIATING ──→ TERMS_AGREED ──→ CONTRACT_SENT ──→ SIGNED
                                  ↑                ↓
                                  └────────────────┘
SIGNED → IN_PRODUCTION → DELIVERED → INVOICED → PAID → RENEWAL_WATCH → PITCHED
LOST is reachable from PITCHED, NEGOTIATING, TERMS_AGREED and CONTRACT_SENT.
```

`RENEWAL_WATCH → PITCHED` is how repeat-deal automation re-enters the loop.

### Two things the state machine enforces

**The terms gate.** On `→ CONTRACT_SENT` it checks `termsApprovedAt` *and*
compares `termsApprovedFingerprint` against a fresh `termsFingerprint(...)` of
the current terms. Approve a deal, then change the money, and the approval is
stale rather than riding along. The check lives at the single choke point every
path goes through — UI and scripts alike — so nothing can send a contract
the creator never saw.

**The benchmark write.** On `→ PAID` it writes an anonymised `TermsBenchmark`
row inside the same transaction. The moat feeds itself. `followerBand()` buckets
are 0-10K, 10K-50K, 50K-100K, 100K-250K, 250K-500K, 500K-1M, 1M-5M, 5M+.

Presentation names live in `labels.ts`, kept out of the state machine so that
file stays rules and nothing else.

---

## 7. Pricing — the terms advisor

`src/lib/deals/advisor.ts`. **Deliberately not a model call.** The comment at the
top is the policy:

> A language model asked to price a sponsorship will produce a confident,
> plausible, unsourced figure, and that figure would go into a real negotiation
> about real money. Claude's judgement is used elsewhere in this product; the
> price is not one of those places.

Four bases, in descending order of trust:

1. **benchmarks** — closed deals for this niche / platform / follower band / format
2. **rate-card** — what the creator says they charge, nudged by how their
   engagement compares with the band it was priced against
3. **market** — a published rate table for the format at that band
   (`marketRates.ts`), labelled as the going rate rather than as a quote
4. **none** — say so. An unsourced number is worse than no number

`TermsAdvice` carries `basis`, `amountCents`, `lowCents`/`highCents`,
`floorCents`, `rateCardCents`, a `confidence`, and `reasoning[]` written for the
operator and the deal log.

`openingTerms.ts` (`adviseOpeningTerms`) is how a new deal gets its opening
price, for both call-born and interest-born deals.

### Metrics

`src/lib/creators/metrics.ts` is the one definition of `SocialAccount.metrics`.
Every field records where it came from, and `source` is `"tiktok-api"` or
`"manual"` so a hand-typed figure never looks synced. `sampleSize` is carried
because one post is not a rate.

**Two engagement rates**, because the industry quotes both and they differ by an
order of magnitude. Never show one without saying which:

- `engagementRateByViews` = (likes + comments + shares) / views
- `engagementRateByFollowers` = (likes + comments + shares) / followers

Deliberately absent: audience age, gender and geography. TikTok's Display API
does not expose them — they need the Business or Creator Marketplace API — and
guessing is worse than not having them.

---

## 8. Guardrails and the approval gates

`src/lib/agents/types.ts` defines both as Zod schemas with defaults.

**Guardrails** — `floorRatesCents` (per format), `maxUsageDays` (30),
`maxExclusivityDays` (0), `doNotWorkWith` (absolute, matches brand name or
category), `offeredFormats`.

**ApprovalPolicy** — all default true (`gateFirstOutreach` was removed with
the outreach pipeline):

| Gate | Can be disabled? |
|---|---|
| `gateOutsideGuardrails` | **no** |
| `gateContractSend` | yes |
| `gateMoney` | **no** |

`src/lib/deals/guardrails.ts` is the check behind the gate. It lives there rather
than anywhere else so the dashboard and every deal path
decide "outside guardrails" the same way. It is "deliberately dumb and total: no
model call, no judgement, just comparisons."

Defaults the creator sees on the setup form if they skip the optional section:
**won't go below half your rate, 30 days of usage, no exclusivity, nothing off
limits.**

---

## 9. The creator surface

`src/app/creator/page.tsx`, ~660 lines, and the most carefully designed page in
the repo. Notes worth keeping:

- Every query scopes on the id from `requireCreator()`, never a route param or a
  form field. It is a separate page tree from the operator console for the same
  reason: there is no shared page where a missing `where` clause leaks a roster.
- Sections render in the order the greeting prioritises them, and an empty
  section is not rendered at all. "An empty 'Your deals' box above the one thing
  that needs doing is furniture."
- `needsYou()` in `src/lib/creators/needsYou.ts` is pure and ordered by what
  costs the creator most to miss: money unsigned → brands who asked → picked
  for a call → calls open. (It replaced `irisGreeting()`; the shortlist and
  drafted-email branches went with Scout and Pitch.)
- The creator's own stats deliberately do **not** live on this page. It is
  "which of these look interesting", and a wall of stats makes it a report
  instead of a conversation.
- Setup asks four questions — niche, handle, follower count, one rate and format.
  It used to ask nine. The negotiating rules sit behind one press with the
  defaults spelled out, "so leaving them alone is a decision rather than an
  omission."

---

## 10. Calls — the newer two-sided surface

Added after the deck work started, and the thing most likely to be missing from
anything written earlier.

**A brand writes a call** at `/brand/calls/new`. Two required fields: `title`
(the headline) and `looking` (who they want). Everything else optional — format,
deliverables, pay range, posting window, spots, vibe, and how long it stays open
(week / fortnight / month / open-ended). The previous version was a nine-field
brief and "brands fill in four fields and abandon the rest."

**Writing is open to every account; publishing is gated.** From
`brand/calls/actions.ts`:

> The roster is the thing membership gates, and it has to be gated because it is
> somebody else's audience data; a call is the brand's own words about its own
> campaign, and making companies wait for approval before they can even describe
> what they want is how you end up with no demand to show creators.

So a call from an ACTIVE member publishes as `OPEN`; from anyone else it lands
`PENDING` and waits for a human read at `/calls`. Publishing a pending call also
approves the account that wrote it — vetting the words and vetting the company is
one judgement, made once.

**The poster is generated**, not uploaded. `src/lib/calls/poster.ts` picks one of
six duotone pairs by FNV-1a hash of `brandAccountId + title`, plus an angle from
the same seed. The accent burnt orange is deliberately *not* in the set: "it
belongs to the logo and to primary controls, and a feed of orange posters would
spend it." Seeding on company-plus-title rather than the row id is what lets the
composer show a live preview that matches what gets posted.

**Creators see** `/creator/calls`: one column of posters, four at a time, no
filter bar, no tabs, no search, no counts. Relevance (a word match on the niche
via `looksRelevant`) decides the order only. Calls they have already answered
leave the feed and sit in a "Yours" section above it, marked "Your hand is up" or
"You're in". **Being on the roster is not required** — the feed is gated on
`requireCreator()` alone.

**Applicant counts are never shown**, in either direction. `spotsLine()` says
"Four spots" or "Two of four spots left" or "All spots taken":

> how many other creators raised a hand is the brand's business, and printing it
> would turn every call into a popularity contest a creator can lose before
> applying.

**Choosing** sets `CHOSEN` and is scoped through the call's owner — "an
application id alone proves nothing about who may decide it." The creator already
volunteered, so this is the second half of a mutual yes and the point at which
Iris can act. The brand sees "Both of you said yes. I'll come to you with terms."

Note that `decide()` only sets the application status. **It does not create a
Deal.** The hand-off from a chosen applicant into the deal pipeline is not wired.

---

## 11. The roster and the consent rules

`/brand/roster`, `requireActiveBrand()`. Lists creators where
`listedOnRoster: true` AND `niche` is set AND at least one social account exists
— "consent first, completeness second… a half-set-up account is not a pitch."

**A brand sees** name, handle, niche, follower count, average views, engagement
by views, and posts sampled.

**A brand never sees** rate cards, floor rates, contact details, or any past
deal. The reasoning, from the file:

> That is the creator's negotiating position, and handing it to the counterparty
> before a conversation starts would gut Iris's leverage on their behalf… the
> price is something Iris quotes.

**Interest is one-way until the creator accepts** — the same consent rule that
governs outreach in the other direction. Coming off the roster stops new brands
finding them; conversations already accepted carry on.

---

## 12. Managers and labels

`/music`. The account is the **company**, not the artist: "Artists never book
this themselves; their managers do, for several artists and several songs over
time." Same account model, same interest list, same consent rule. `kind: MUSIC`.

What differs is the brief. A song carries a link, a one-line feeling, a posting
window, a count and a budget — and the pitch is one price for the whole wave and
one invoice, with creators setting their own rates and the total visible before
anything is booked. **Sound placement** is a format Iris prices like any other.

Songs accumulate on the account page in every membership state, so a manager on
the waiting list can line up the next release.

---

## 13. What is NOT built yet

The honest list. Each of these is a real gap, not a rough edge.

| Area | State |
|---|---|
| **Sending email** | Nothing in the codebase can send. `/outreach` drafts invitations to brands and the operator sends by hand. Deliberate for now |
| **Payments** | Funding runs through Stripe (`src/lib/money/`); see `stripe-runbook.md` |
| **E-sign** | Vendor TBD |
| **Chosen applicant → Deal** | Converted by an operator from the dashboard queue, not automatically |
| **Audience demographics** | Not available from TikTok's Display API; deliberately absent rather than guessed |

---

## 14. Stack, commands, environment

- Next.js 16.3.3 (App Router, TS, Tailwind 4) on Vercel
- Postgres + Prisma 6
- `@anthropic-ai/sdk` ^0.122.0 for the agent layer
- Zod 4 for every agent contract
- CardPointe intended for payments (cards + ACH); never holds funds

```bash
npm install
npx prisma generate
npm run dev
```

`npm run lint` · `npm run build` · `npm run db:deploy` (`prisma migrate deploy`).
`postinstall` runs `prisma generate`.

Scripts: `scripts/backfill-brand-summaries.cjs`, `scripts/purge-brand-accounts.cjs`.

**`AGENTS.md` is written and re-added by `next dev`.** It tells agents this is a
Next.js version with breaking changes and to read `node_modules/next/dist/docs/`
before writing code. Removing it from a diff just recreates the uncommitted
change; committing it with your work keeps the tree clean.

### Operational notes from earlier sessions

Recorded previously rather than verified today — check before relying on any of it.

- **`DATABASE_URL` in `.env` and `.env.local` points at the live Neon database.**
  Never run test writes locally.
- `.env.local`'s `NSPIIRE_*` secrets are empty, so sign-in fails closed. Use the
  `nspiire-auth` launch config for local auth.
- The operator console username is `operator`; the gate fails closed. Brands must
  never be given it — their gate is membership, not the console.
- Production deploys are `vercel --prod` from the main checkout only.
- `main`, the branch and the worktree were last recorded as one commit, with the
  worktree on a detached HEAD.

---

## 15. Auth and route gating

`src/proxy.ts` — Next 16's rename of `middleware.ts`.

**Private by default.** The matcher gates everything by *exclusion*, so a new
route is private unless deliberately exempted: "the opposite mistake (a new page
added to an allowlist-by-omission) is the one that leaks a roster."

Public paths, each for a stated reason: `/`, `/login`, `/terms`, `/privacy`
(TikTok's app review needs the last two reachable without auth),
`/api/tiktok/callback` (TikTok redirects here after consent; protected by its own
CSRF state cookie instead), `/creator/login`, `/creator/set-password`,
`/brand/login`, `/brand/apply`, `/music`.

Also excluded from the matcher, alongside Next's assets: `opengraph-image`,
`apple-icon`, `manifest.webmanifest`, `app-icon/`. These must be anonymously
reachable or link previews and home-screen icons fail silently — "the phone just
installs a blank tile."

**Three audiences, three cookies**: `nspiire_creator`, `nspiire_brand`,
`nspiire_op`. None opens another's surface. The proxy checks *presence only* —
Next's docs are explicit that this layer is an optimistic check and not an
authorization solution. The real boundaries are `requireOperator()`,
`requireCreator()`, `requireBrandAccount()` and `requireActiveBrand()` in
`src/lib/auth/`.

`/api/*` returns a 401 JSON body rather than redirecting, because a `fetch()`
that follows a redirect to `/login` resolves to HTML with a 200 and a caller
checking `res.ok` reads that as success.

---

## 16. The two decks

Both built this session from the code above, as Slides artifacts.

### Creator deck — 15 slides

**<https://claude.ai/artifact/A7rBH445pgZkaPmQWrzdvE>**

Shared as **"anyone with the link"** — that link works for anyone holding it.

Cover · What Iris does · Four answers and she can start · The lines she
negotiates inside · Brands I found for you · Where your price comes from · Read
it before it goes · She holds the line · The contract · Getting paid · Being
found by brands · Open calls · Nothing moves without you · One deal, nine states ·
What Iris is, and isn't

Speaker notes were **rewritten for a creator reading alone**. Two honest caveats
live in those notes rather than on slides: that email is sent by hand today, and
that the payment gateway is still being connected.

### Brand deck — 12 slides

**<https://claude.ai/artifact/MJZ9Dw6MjnwBnvkbrXritD>**

**Private.** Nobody else can open that link until it is shared from the page's
Share menu.

Cover · Not a marketplace · Two ways in · Put out a call · The hands that go up ·
Browse the roster · You cannot see their rate · What gets written down · Paying
for it · A song is a brief · How to join · What this is, and isn't

**Its speaker notes are still the internal presenter versions** and have not been
cleaned. At least one should not reach a brand in writing:

> "The honest version: if you could see the floor, you would open at the floor,
> and every creator on the roster would be worse off for being here."

### Both decks

- Invented example data, labelled as examples on the slides: Maison Lavande,
  Terroir Club, Verre & Co., Dani Reyes / @wine.blind, and the figures around them.
- Neither has been render-checked. There is no Playwright install on this machine
  for the Slides viewer's preview script, so every slide was sized against the
  1080px canvas by hand instead. The slides with fixed-height elements (the call
  posters) are the ones to click through first.
- Source files live in this session's scratchpad, which is cleared on reboot. The
  published artifacts are the durable copy; re-read them from the artifact rather
  than looking for the local folder.

### Deck design system, if you make a third

Reuse these so the set stays consistent.

```
--ink         #1c1a17    warm near-black (dark backgrounds, body text on light)
--paper       #fdfbf7    primary light background
--cream       #f5f1ea    secondary light background
--accent      #bf5700    UT Austin Burnt Orange, PMS 159 — fills and rules only
--accent-deep #8f3f00    accent statement slides, buttons (6.5:1 with cream)
--accent-text #9e4400    the accent as text on light grounds (6.3:1)
--accent-light #e07b2c   the accent as text on ink (5.8:1)
--muted       #5c5750    body text on light
--muted-light #bdb5a8    body text on ink
--line        #dcd4c7    hairlines and card borders
```

Type: **Rubik** 400–700 for headings, labels and numbers; **Libre Baskerville**
400/700 for body. Scale 132 / 76 / 38 / 34 / 28 / 26 / 24. Nothing under 24px.

Note the app itself uses **Jost** as its display face (self-hosted for the
wordmark, exposed as `font-display`) and system Arial for body — the decks do not
match the app's type, only its colour.

---

## 17. Open threads

- The brand deck's speaker notes need the same rewrite the creator deck's got,
  before that deck goes to any brand.
- The brand deck is private; it needs sharing or exporting before it can be sent.
- Neither deck is render-verified.
- The creator deck's `rules` → `shortlist` run puts two paper-background slides
  together. Cosmetic, pre-existing, not worth churning alone.
- Earlier sessions recorded two unanswered product decisions and a priority that
  the creator surface "must feel curated" — deal presentation, a brand review
  gate, bigger type. **The brand review gate now exists** (pending calls queue at
  `/calls`). The other items and the two open decisions are not reproduced here;
  their content was not in this session.

---

## What this file does not cover

Read today: `README.md`, `AGENTS.md`, `package.json`, `prisma/schema.prisma`,
`src/proxy.ts`, `src/app/globals.css`, all of `src/lib/agents/`, `src/lib/deals/`
(state machine, labels, guardrails, advisor head, creatorAdvice),
`src/lib/creators/metrics.ts`, `src/lib/calls/poster.ts`,
`src/components/Iris.tsx`, `src/components/Logo.tsx`, the landing page, the whole
creator surface, the whole brand surface, `/music`, and the two operator console
pages for brands and calls.

**Not opened**, so nothing above should be taken as describing them: the operator
`/dashboard`, `/deals*`, `/creators*` and `/onboarding` pages; `src/lib/auth/*`;
`src/lib/brands/*`; `src/lib/tiktok/*`; `/creator/calls/[id]`;
`src/components/CallPoster.tsx` and `FormGate.tsx`; `/terms` and `/privacy`;
the migration history; both `scripts/*.cjs`; and `src/lib/deals/`
`marketRates.ts`, `openingTerms.ts` and `terms.ts` beyond their signatures.

There are no tests in this repo.
