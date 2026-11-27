# Switching Stripe on, and proving the money loop works

Written 2026-11-27. Everything in `src/lib/money/stripe.ts` is written but has
never run against Stripe — there are no keys on any machine. This is how to
give it keys, walk one deal from "agreed" to "the creator got paid" in test
mode, and know afterwards that it actually worked rather than merely not
erroring.

Read it in order. The parts build on each other: a transfer cannot be tested
until a charge has settled, and a charge cannot be tested until a creator has
an onboarded account to eventually pay.

---

## 0. The fee

**10% of a deal, charged half to each side** — 5% off the creator's payout and
5% added to the brand's bill. `NSPIIRE_CREATOR_FEE_BPS=500` and
`NSPIIRE_BRAND_FEE_BPS=500`. The reasoning lives in
[funding.ts](src/lib/money/funding.ts) next to the constants, where anyone
changing them will read it.

The brand's share is **added to** the deal rather than carved out of it:

| A $500 deal | |
| --- | --- |
| Brand is charged | **$525** (deal + 5%) |
| Creator receives | **$475** (deal − 5%) |
| Nspiire keeps | **$50** |

So the agreed number stays what the creator is owed before their own fee.
Deducting both fees from one $500 charge would have quietly made a "$500 deal"
into $450, which is how a marketplace comes to feel like it is skimming.

Two things follow from this that matter when you test:

- **Stripe's Checkout page shows two line items** — the placement and the fee,
  priced separately. The brand-side complaint about every comparable
  marketplace is a surprise line on a bill, so the fee is named on the last
  screen before they pay and on the receipt they keep.
- **`amount_total` on the webhook is $525, not $500.** The route compares
  against the computed charge, not the stored deal. Getting that backwards
  rejects every correct payment and leaves the money loop stuck at AWAITING
  forever, saying only "amount does not match".

If a deal dies, the brand's fee comes back with the rest — on a full return and
on a kill fee alike. No placement happened, so Nspiire earned nothing on either
side.

Set both vars explicitly in production. A blank value falls back to 500, but
relying on a fallback for a number that decides what creators are paid is how
it silently changes when the fallback does. Every `Funding` row snapshots both
rates, so a later change never restates a deal either side has already seen.

Everything below works at any rate, including `0` on either side.

---

## 1. What has to be true on the Stripe side

Four things, in the dashboard, in test mode:

1. **Connect enabled**, with **Express** accounts. Settings → Connect. Without
   this, `POST /v1/accounts` fails and no creator can be onboarded.
2. **The platform profile completed.** Connect → Settings → Platform profile.
   Stripe asks who loses money when something goes wrong and will refuse
   transfers until it is answered, *including in test mode*. This is the step
   most likely to stop you cold on an otherwise correct setup — the error does
   not say "fill in your platform profile", it says the capability is
   unavailable.
3. **Payouts to the platform balance** — the default, but worth confirming the
   balance is set to accumulate rather than auto-pay-out to your own bank
   daily. Separate charges and transfers only works if the money is still in
   the platform balance when the transfer happens; an automatic daily payout
   can sweep it out from under a release.
4. **The webhook**. In dev you do not register one — see §2. In production,
   Developers → Webhooks → add `https://<your-domain>/api/stripe/webhook`
   listening for **`checkout.session.completed`** and nothing else. The route
   returns 200 to every other event type so Stripe stops retrying, but there is
   no reason to send them.

API version: the client pins `Stripe-Version: 2026-11-17`
([stripe.ts:38](src/lib/money/stripe.ts:38)). If Stripe rejects the version,
that pin is why, and changing it is a deliberate upgrade, not a quick fix —
the response shapes this code reads (`payouts_enabled`, `amount_total`,
`client_reference_id`) are what that version returns.

---

## 2. The webhook secret, and why `stripe listen` is not optional

The webhook is the **only** thing in the product that marks a funding paid.
Not the brand's browser coming back from Checkout — that proves nothing, and
[brand/review/actions.ts](src/app/brand/review/actions.ts) says so in a
comment. So until the webhook can reach your machine, the loop stops dead at
"the brand paid and nothing happened".

```bash
stripe login && stripe listen --forward-to localhost:3100/api/stripe/webhook
```

It prints `whsec_...`. That is `STRIPE_WEBHOOK_SECRET`, and it is a **different
secret each time you start `stripe listen`** — a stale one gives you a clean
400 and a funding that never funds, which looks exactly like a bug in the code.
When a payment appears in the Stripe dashboard but the row stays `AWAITING`,
check this first.

`verifyWebhook` accepts several `v1` signatures from one header, so a secret
roll does not drop events mid-flight. It refuses anything older than five
minutes, so a captured webhook cannot be replayed at you later.

---

## 3. A database you are allowed to write to

`DATABASE_URL` in `.env` and `.env.local` is the **live Neon database**. None
of this can be tested against it. The rig that works:

```bash
cd /Users/wesbailey/Downloads/nspiire && npm i --no-save embedded-postgres
```

Then a throwaway Postgres on port 54329 (`persistent: true`), `prisma migrate
deploy` against *that* URL, seed a brand/creator/deal, and `next build` +
`next start -p 3200`.

Two notes specific to this:

- **The funding table exists in your test rig and does not yet exist in
  production.** `prisma migrate deploy` against a fresh database applies all 20
  migrations including `20261127160000_deal_funding`; production is one
  migration behind. See §8.
- `next dev` will refuse to start a second instance in this folder, and port
  3100 is usually held. `next start` on another port is the way in, and it
  doubles as a full route compile.

The Stripe keys go in the same place as the database URL for that run —
`.claude/launch.json` config or an inline `env`, alongside
`NSPIIRE_SESSION_SECRET` and `NSPIIRE_OPERATOR_PASSWORD`, which are blank in
`.env.local` and make sign-in fail closed if you forget them. `launch.json` is
tracked; restore it afterwards.

---

## 4. Walking the loop

Six Stripe calls exist. Five of them are on this path, in this order. Each step
says what to click, which call it makes, and **what to check afterwards** —
because most of these fail silently in the direction of "nothing happened".

### 4a. The creator gets an account — `POST /v1/accounts`, `POST /v1/account_links`

Sign in as the creator, go to `/creator`, "Getting paid" section, click the
button that starts payout setup ([creator/actions.ts:667](src/app/creator/actions.ts:667)).

You land on Stripe's hosted Express onboarding. In test mode there is a
**"Use test data"** / skip-ahead affordance on each step — take it; typing real
details into test mode teaches you nothing. Use `000-000-0000` for the phone
and `000000000` for the SSN placeholder where Stripe asks.

You come back to `/creator?payout=back`. **Coming back does not mean you are
done** — an Express account can sit half-onboarded for weeks. Click the refresh
button, which calls `GET /v1/accounts/:id`
([creator/actions.ts:717](src/app/creator/actions.ts:717)) and writes
`payoutsEnabled`.

- ✅ `/creator?payout=ready` and the section says payouts are on.
- ⚠️ `payout=waiting` means Stripe has the account but not enough of it. Check
  the account in the Connect dashboard for what it is still missing. This is
  the correct behaviour, not a failure — the alternative is discovering it at
  release time, in front of a creator expecting money.
- `Creator.stripeAccountId` is `@unique`, and the idempotency key is
  `acct:<creatorId>`, so clicking twice cannot make two accounts.

### 4b. An operator asks the brand for the money — no Stripe call

`/deals/<id>`, the **Money** section, **"Ask the brand to fund it"**
([the deal page](src/app/deals/[id]/page.tsx:535)). This only writes
a `Funding` row at `AWAITING` and snapshots `feeBps`. Worth testing the refusals
rather than the happy path:

- A deal with no creator approval → refused.
- A deal where the terms changed after approval → refused, with the message
  about approving again. This is the same fingerprint check that gates a
  contract going out, and it is the reason a brand can never be asked to pay a
  number the creator did not agree to.
- A second funding while one is live → refused.

The dashboard surfaces deals stuck before this step as **"Agreed, nobody asked
for the money"**. If that list is populated and this step never gets clicked,
the whole loop stalls there invisibly, which is exactly why that panel exists.

### 4c. The creator tries to work early — the gate

Before funding, sign in as the creator, go to `/creator/work` and try to submit
a cut. You should be bounced to `/creator/work?error=unfunded`.

**Test this deliberately.** It is the single check the whole design rests on
([creator/work/actions.ts](src/app/creator/work/actions.ts)), it is one `if`,
and if it ever regresses, nothing else about the product will look broken —
creators will just quietly start working for free again.

Also confirm the row shows under "waiting on the brand to pay". A creator who
is blocked and told nothing assumes the product is broken.

### 4d. The brand pays — `POST /v1/customers`, `POST /v1/checkout/sessions`

Sign in as the brand, `/brand/review`. The **"Waiting on you to fund"** block is
first on the page, because it is the only thing there that someone else is
blocked on. It itemises the deal, the fee and the total before the brand
commits to anything; check those three numbers agree with §0 before you click,
because this page and Stripe's are the only two places a brand sees the fee.

Click through to Stripe's hosted Checkout, which should show **two line items**
— the placement and the Nspiire fee — adding to the same total.

- Card: `4242 4242 4242 4242`, any future expiry, any CVC.
- ACH: Stripe's test bank is `Test Institution` with username `user_good` /
  password `pass_good` through the Financial Connections dialog.
  **Use the card for your first pass** — ACH test payments stay `processing`
  for a while and you cannot test a transfer out of money that has not settled.
- `payment_method_types` is `["card", "us_bank_account"]` on purpose: a $5,000
  placement on a card is an interchange bill nobody needs, and ACH cannot be
  charged back on a whim.

Then watch two things at once:

1. `stripe listen` prints `checkout.session.completed` and your route answering
   `200 {"received":true,"detail":"funded"}`. If it instead says
   `amount does not match the funding`, the charged total and the computed one
   disagree — read the note the route wrote on the row, which names both.
2. The `Funding` row flips to `FUNDED` with `fundedAt` and `paymentIntentId`.

Three negative cases here are worth the five minutes, because all three are
things that happen in production:

- **Replay.** `stripe events resend <evt_id>` after the row is already `FUNDED`.
  Expect `200 "already funded"` and **no** second payment recorded. The claim
  is `updateMany` scoped on `status: "AWAITING"`, so two deliveries racing
  cannot both win.
- **A short payment.** Hard to produce through Checkout; easiest by editing
  `amount_total` in a forged body — which then fails the signature, so in
  practice trust the unit test for this one. What it does: leaves the row
  `AWAITING` and writes the discrepancy into `note` for a human. It does **not**
  clear the creator to work. Silently accepting a short payment would mean a
  creator making content for money that is not there.
- **A tampered body.** `curl` the route with a valid-looking signature header
  and a changed body → `400 {"error":"bad signature"}`, nothing touched. The
  route says nothing about *why*, deliberately.

### 4e. The creator delivers, the brand accepts, the post goes live

Normal product flow, no Stripe involved. Get the deal to `DELIVERED` with an
accepted submission and a posted URL. For a non-TikTok URL the verifier will
report it as uncheckable, which is fine and is the point of the next step.

### 4f. Release — `POST /v1/transfers`

`/deals/<id>`, Money section, the **“Pay &lt;the creator&gt;”** button
([the deal page](src/app/deals/[id]/page.tsx:611)).

This is where test mode most often bites, in two ways:

- **No available balance.** The charge has to have settled into the platform
  balance. Card payments in test mode land quickly; ACH does not. If the
  transfer fails for insufficient funds, that is Stripe's accounting, not this
  code. You can prime a test balance with the dashboard's test-funds affordance
  or `POST /v1/topups` using `4000 0000 0000 0077`.
- **The creator's `transfers` capability is not active.** §4a has to have
  reached `payouts_enabled: true` for real, not just "the account exists".

What to check after:

- The transfer exists in Stripe with `transfer_group: deal:<dealId>`, so the
  charge and the payout are visibly two halves of one deal in the dashboard.
- `fee + net` on the row equals the gross **exactly**. The fee is rounded and
  the net is the remainder, verified across 20,000 amounts, so no cent is
  invented or lost.
- The deal walked `DELIVERED → INVOICED → PAID`, each step through
  `transition()` with a `DealTransition` row. `INVOICED` is now a misnomer —
  with funding-before-work there is no invoice — but it is in the database enum,
  so release walks through it rather than renaming an enum production already
  holds.
- **Click release twice, fast.** The idempotency key is `transfer:<fundingId>`
  with no timestamp and no attempt counter, so Stripe returns the first
  transfer rather than making a second. This is the most important line in the
  Stripe client; prove it rather than trusting it.

Note what release **does not** require: a `verified` verdict. Verification is
TikTok-only, so demanding proof would strand every creator who posted to
Instagram with work the brand already accepted. What blocks is disproof — the
platform itself saying the post is not there, with the full history scanned.
Everything softer is shown to the operator as doubt and left to their judgement.

### 4g. Return and kill fee — `POST /v1/refunds`

Two more actions on the same section: return the whole thing, or release the
kill fee (30%, gated on the brand having actually had and used its revision
rounds) and return the remainder. The refund key is
`refund:<fundingId>:<amountCents>`, because a full return and a partial return
on the same funding are genuinely different actions.

No platform fee is taken on a kill fee.

---

## 5. If Stripe is not configured at all

Worth one pass with the keys **removed**, because this is the state every
deployment is in today and will be in again if a key is rotated badly:

- `/creator` "Getting paid" explains there is no payout rail yet instead of
  offering a button that throws.
- `/deals/<id>` shows a banner saying no money can move, and still offers
  **"Or record money that arrived another way"** with a required note. The product has to
  work before a lawyer signs off on Stripe, and a bank transfer nobody can
  record is a feature nobody can use. `offPlatform: true` keeps "an operator saw
  this land" and "Stripe confirms this landed" as different facts.
- `POST /api/stripe/webhook` returns `503`, not a crash.
- Every Stripe call throws `StripeNotConfiguredError` **before** any state
  changes, so a half-configured deployment cannot half-move money.

And one pass with a **test** key in place, confirming the test-mode banner shows
on the deal page. An operator should never be unsure whether the money they just
released was real.

---

## 6. What is already proven without Stripe

```bash
npm test
```

59 tests, in [funding.test.ts](src/lib/money/funding.test.ts) and
[stripe.test.ts](src/lib/money/stripe.test.ts), beside the modules they check.
`node --test` and `node:assert`, no framework and no new dependency: these
modules are pure integers, dates and comparisons, so there is nothing to mock
and a test runner would add nothing but a dependency. Node strips the types and
runs the real source, so there is no build step between the code that moves
money and the code that checks it.

What they cover: the two-sided split, including that what comes in minus what
Nspiire keeps is exactly what goes out, across every combination of amount and
both rates; that a kill fee returns the brand's own fee too; the settlement
state machine and
that every settled state is terminal; the blank-env-var fee bug; business-day
review deadlines; the kill-fee gate; the form encoder that builds
`line_items[0][price_data][unit_amount]`; the release rule blocking on disproof
only; and the webhook lock against a wrong secret, a tampered body, a replay
past tolerance, a future timestamp, five kinds of malformed header, a missing
secret, and multiple `v1` signatures during a secret roll.

They were checked by mutation, not just by passing. Letting `AWAITING` clear a
creator to work, making `verifyWebhook` accept any signature, forgetting to add
the brand's fee to the charge, keeping that fee on a dead deal, and rounding the
creator's net separately instead of taking the remainder — each one fails the
tests that exist to catch it. A suite that cannot fail is worse than no suite,
because it gets mistaken for one.

**The webhook route itself has also been run end to end**, which the pure tests
cannot do: a throwaway Postgres, a real `next start`, and genuinely signed
payloads posted over HTTP. $525 funds the row; $500 — the deal amount, which is
what a wrong comparison would expect — is refused and leaves the discrepancy
written down; a replay is a no-op; and a wrong secret, a tampered body and a
stale timestamp each get a 400. That rig is described in §3 and is worth
rebuilding before any change to the money path.

What they do **not** cover is anything that calls Stripe, Prisma or the
network. That is what §4 is for, and it is the reason §4 exists as a manual
walk rather than a script.

---

## 7. Test-mode gotchas, collected

| Symptom | Cause |
| --- | --- |
| Payment succeeds, row stays `AWAITING` | `STRIPE_WEBHOOK_SECRET` is from an older `stripe listen` |
| `400 bad signature` on every event | Same, or a proxy that reparsed the body (the route reads raw text first for exactly this reason) |
| Transfer fails, capability unavailable | Connect platform profile not completed in the dashboard |
| Transfer fails, insufficient funds | Charge not settled yet (ACH), or an automatic payout swept the balance |
| `payout=waiting` forever | Express onboarding genuinely incomplete — check the account in Connect |
| Stripe rejects the API version | The `2026-11-17` pin; upgrading it is a deliberate change |

---

## 8. Before live money

Five things, roughly in order of how hard they are to fix later:

1. **The agent-of-payee question.** Whether a marketplace collecting on a
   payee's behalf needs its own money-transmitter licence varies by state, and
   is usually answered by the agent-of-payee exemption. The design keeps funds
   at Stripe rather than in an Nspiire account specifically so this question has
   a good answer — but it needs a lawyer's yes, not mine. Nothing should take
   live money until then.
2. **Migrations before pushes.** `20261127160000_deal_funding` is applied as
   of 2026-11-27, but the lesson it taught stands: pushing to main
   auto-deploys to production, and `requireCreator()` and
   `requireBrandAccount()` both fetch full rows with no `select` — so Prisma
   asks for every column in the schema. One unapplied `ADD COLUMN` therefore
   takes down the whole creator surface and the whole brand surface, not just
   the feature that added it. Run `npm run db:deploy` first, every time.
3. **`Call.budgetCents` vs `Call.payMinCents`/`payMaxCents`.** Two notions of
   "the brand's money on a call" now exist side by side, added the same day by
   two sessions. Decide which one wins before both grow UI.
4. **A minimum fee, if small deals dominate.** At 10% a sub-$150 card-funded
   deal leaves a few dollars after Stripe. There is no minimum-fee concept in
   the code today; if the roster turns out to live at that end, a floor is the
   right answer rather than a higher percentage.
5. **Chargebacks.** A card dispute can arrive up to ~120 days after the charge,
   long after the creator has been paid and the money has left the platform
   balance. ACH is the mitigation, not a fix. Nothing in the code handles a
   dispute today — there is no `charge.dispute.created` handler, and the
   platform profile answer in §1.2 is Stripe asking who eats that loss.
