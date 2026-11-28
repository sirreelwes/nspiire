# Nspiire — the legal and security register for live money

Written 28 November 2026, from the code as it stands. Everything below was read
out of this repo; where something is a judgement or needs a lawyer it says so.

Companion to [stripe-runbook.md](../stripe-runbook.md), which covers *proving
the money loop works*. This covers *being allowed to run it*.

**This is not legal advice and I am not your lawyer.** It is a register of what
the code does, where that lands you, and what a lawyer needs to be asked. The
register's job is to make the lawyer's hour cheap: they should be answering
questions, not discovering the product.

---

## The two things that can actually stop you

Everything else on this page is work. These two are gates.

1. **§ 2 — money transmission.** Unlicensed money transmission is a felony in
   most states. The design has a good answer; it needs a lawyer's yes.
2. **§ 9 — no acceptance record.** Nobody has agreed to anything. There is no
   `termsAcceptedAt` column anywhere in the schema. Every clause in the three
   documents beside this one is unenforceable until that exists, and it is
   half a day's work.

And one thing that is live and wrong right now, before any of it: the Payments
section of the deployed `/terms` page says Nspiire "does not hold, receive, or
transmit your money." Under the funding design that is false. See
[creator-terms.md](./creator-terms.md).

---

## 1. Who contracts with whom

The structure I'd recommend, and the one the three documents here are written
to:

```
          Nspiire Creator Terms              Nspiire Brand Terms
Creator ◄───────────────────────► Nspiire ◄──────────────────────► Brand
   │                            (administrator,                      │
   │                             payment agent)                       │
   └──────────────────────  Campaign Agreement  ─────────────────────┘
                              (per deal)
```

**Nspiire is not a party to the Campaign Agreement.** Three reasons, in order of
how much they cost to get wrong:

- **Liability.** As a party, you are on the hook for the creator's
  non-delivery, the brand's non-payment, an infringement claim over the
  content, and an FTC action over a missing disclosure. As administrator you
  are not. Influencer-marketing platforms that became parties to their own
  deals are the ones that got sued over them.
- **The agency clause needs it.** You collect money *for the creator*. That is
  only coherent if the debt is the brand's to the creator and you are standing
  in the middle of it. If you were the counterparty, you would be buying from
  the creator and reselling to the brand, which is a different business, a
  different tax treatment, and squarely money transmission with no exemption.
- **It is what you already tell people.** "Iris finds the brands, writes the
  pitch, holds the line on your rate" — an administrator, not a buyer. The
  `nspiire-buys-direct` rule (the counterparty is always the creator, never a
  manager) is the same instinct pointed at the other side of the table.

**What makes this real rather than a diagram:** the Campaign Agreement's § 1
is formation out of two events the code already records immutably — the
creator's `termsApprovedAt` + `termsApprovedFingerprint`, and the brand's
funding webhook. You have offer and acceptance, timestamped, fingerprinted and
tamper-evident, without a signature page or a DocuSign bill. Very few
marketplaces this size can say that.

### The dead `Contract` model

`prisma/schema.prisma:319` has a `Contract` model with `templateId`, `fileUrl`,
`riskFlags`, `sentAt` and `signedAt`. `DealState` has `CONTRACT_SENT` and
`SIGNED`. **Nothing in `src/` ever writes a `Contract` row** — I grepped. The
Counsel agent (`src/lib/agents/counsel.ts`) prompts a model to assemble a
contract from a `templateId` "from the clause/template library", and there is
no clause library and no template.

Two ways to go, and the first is better:

- **Render the Campaign Agreement from the terms, deterministically.** No model
  call. The template is `legal/campaign-agreement.md`, the merge fields come
  from `DealTerms` and `dealSplit()`, and the output is stored on the
  `Contract` row with the fingerprint it was rendered from. A contract is
  arithmetic and a template; a model in that path can only introduce drift
  between what the document says and what the code enforces.
- Keep Counsel for what it is good at: **redlining a contract a brand sends
  in**. That is the mode with real value — reading someone else's paper for
  perpetual usage grants and 90-day payment terms — and it is already written.

Keep `SIGNED` out of the money path. The creator's approval and the brand's
funding are the formation events; a signature step on top is a place for a deal
to die with the money already charged.

---

## 2. Money transmission — the one that can stop launch

### What the code actually does with the money

From `src/lib/money/stripe.ts` and the runbook: **separate charges and
transfers.** The brand's card is charged to **Nspiire's own Stripe platform
account**. The money lands in **Nspiire's platform balance**. A
`POST /v1/transfers` later moves it to the creator's Express account.

So the honest description is: Nspiire receives funds belonging to the creator,
holds them (at its payment processor, in its own balance), and transmits them
to the creator on a condition. **That is money transmission** on the face of
most state definitions. The code's comment that "Nspiire holds nothing at any
point" is true about Nspiire's *bank account* and misleading about Nspiire's
*balance* — Stripe is the custodian, but the balance is yours, and a Stripe
payout sweep would land it in your bank.

I would not paper over this. The design is genuinely better than the
alternative — it is *why* you have an exemption to argue — but the argument has
to start from what is true.

### The exemption you are relying on

**Agent of the payee.** Roughly half the states exempt a person who, under a
written agreement with the payee, receives money for goods or services the
payee provided, where payment to the agent discharges the payer's obligation to
the payee. The conditions recur across those statutes:

| Condition | Where it is met |
| --- | --- |
| Written appointment by the payee | **[creator-terms.md § 3](./creator-terms.md#3-nspiire-collects-your-money-for-you)** — does not exist today |
| Payment to agent = payment to payee | same clause, said explicitly |
| Agent acts for the *payee*, not the payer | the creator appoints; the brand does not |
| Money is for goods/services actually provided | a campaign placement |
| Narrow scope, no stored value, no cash-out | no wallet, no balance, no withdrawal |

Things in the design that help, and that you should hand a lawyer rather than
make them find:

- There is **no wallet**. A creator cannot hold a balance on Nspiire, cannot
  top one up, cannot withdraw at will. One campaign, one charge, one transfer.
- The money is **purpose-bound** from the moment it is charged. `FUNDING_FLOW`
  in `src/lib/money/funding.ts` permits exactly `FUNDED → RELEASED |
  PART_RELEASED | RETURNED`. There is no path to anywhere else.
- Nothing is **reversible**. Every settled state is terminal; a correction is a
  new row plus a note. The ledger an examiner reads is the ledger of what
  happened.
- **No creator-to-creator and no brand-to-brand movement.** Money moves in one
  direction between two identified parties on one identified campaign.

### What is not covered, and must be asked

- **New York does not recognise the agent-of-payee exemption.** Nor do several
  others, and the states that do define it differently. The question is not
  "are we exempt" but "in which states, and what do we do in the rest" — geofence,
  a licensed partner, or a different flow.
- **The brand-side 5%.** You are charging the *payer* a fee. The exemption is
  about acting for the payee. Charging both sides is ordinary marketplace
  practice and I do not think it breaks the analysis, but it is the first thing
  I would want a specialist to look at, because it is the one fact that makes
  you look like you are also serving the payer.
- **The membership subscription is not affected** — that is your own revenue
  for your own service. No agency question at all.
- **Federal.** FinCEN MSB registration turns on the payment-processor exemption
  rather than agent-of-payee. Stripe is the processor of record here, which is
  the right posture, but confirm.
- **Sanctions.** Stripe Connect screens connected accounts at onboarding. You
  are still obliged not to deal with sanctioned parties, and brands do not go
  through Connect onboarding at all. At your size this is a documented process,
  not software.

### Ask a specialist, not a generalist

This is a specific bar — payments / money-services regulatory counsel, not the
lawyer who formed the LLC. Budget 6–12 hours for a written memo covering: the
exemption state by state for your launch states, whether the brand-side fee
disturbs it, and FinCEN. Bring them: this section, `funding.ts`, the schema's
`Funding` model, and the runbook. An hour of their time spent reading code is
an hour you paid for.

**Until that memo exists, take no live money.** `offPlatform` recording and the
off-rail bank-transfer path in `src/lib/money/` let you run real campaigns
before Stripe has keys, which is the right way to spend the waiting time.

---

## 3. FTC disclosure

16 CFR Part 255, the 2023 revision. Mostly good news: `src/lib/content/verify.ts`
already reads captions for `#ad`, `#ads`, `#advert`, `#advertisement`,
`#sponsored`, and the comment there already notes that `#sp`, `#spon`,
`#collab` and `#gifted` are the ambiguous ones the FTC calls out. That is a
better-informed disclosure check than most of the industry ships.

What is missing is the contractual and reporting half:

- **Nobody is contractually obliged to disclose.** The check reads posts; no
  document requires the creator to disclose or forbids the brand from asking
  them not to. Campaign Agreement § 7 and Brand Terms § 6 are that.
- **The brand's monitoring duty is a product opportunity you are not taking.**
  The FTC says a brand must *monitor* its influencers, and that sending
  guidelines is "important but insufficient." You already compute the thing
  that discharges that duty. Show it to the brand as a per-campaign compliance
  record, and keep it. That is a feature brands will pay for and a reason they
  will not go around you.
- **`disclosure: null` is doing a lot of quiet work.** `verify.ts` returns
  `null` when the caption could not be read, and non-TikTok platforms are not
  checked at all. The operator surface must never render "no disclosure found"
  and "could not check" the same way — the comments in `verify.ts` show you
  know this; make sure the brand-facing version keeps it.
- **Platform toggles are not a disclosure.** TikTok's paid-partnership switch
  does not show up in the caption and is not enough on its own. Say so to
  creators where they post, not only in a contract.
- **Substantiation flows the other way.** A creator reciting a brand's claim is
  liable for it. Campaign Agreement § 7 makes the brand hand over any required
  claim in writing with its substantiation. Consider a field on `Call` for
  required claims, so it is captured rather than left in DMs.

---

## 4. The membership subscription

`BILLING_OPEN` is `false` (`src/lib/creators/standing.ts:89`), there is no
checkout, and the membership page says so. **Nothing is live, so nothing is
wrong yet** — and this is the cheapest moment in the product's life to build
the consent plumbing.

What applies when you turn it on: **ROSCA** (clear and conspicuous disclosure
before billing, express informed consent, simple cancellation), **California's
ARL** as amended by AB 2863 — in force since 1 July 2025 and the strictest
standard, so build to it — and roughly 30 other state ARLs.

The federal "click-to-cancel" amendments were vacated by the Eighth Circuit in
July 2025 on procedural grounds, the FTC recodified the old rule in February
2026, and a new rulemaking opened in March 2026 with nothing adopted yet. Do
not read that as relief: the FTC is pursuing the same conduct under § 5 and
ROSCA directly, and California's law is independent of all of it.

The requirements, concretely:

- **Separate affirmative consent to the renewal**, not bundled into "I agree to
  the Terms." A distinct checkbox, next to the price and period.
- **Consent records kept 3 years**, or 1 year after cancellation, whichever is
  longer. This needs a table: what was shown, when, from what IP, which price.
- **Cancellation online, in the app, in no more steps than signing up took.**
  A retention offer is allowed only beside a continuously visible cancel
  button.
- **An annual reminder** that it is still running.
- **7–30 days' notice before any price increase.**

Two things already right and worth keeping: the membership page's refusal to
cancel a subscription on a creator's behalf when they grow past the line
(stated plainly, which is the honest version), and the page saying outright
that paying does not buy work. The second one is the claim that would otherwise
make this a deceptive-practices problem rather than a disclosure one.

Covered in [creator-terms.md § 5](./creator-terms.md#5-membership).

---

## 5. Chargebacks

The runbook's § 8.5 names this and the code does nothing about it. It is the
most likely way you lose real money in year one.

**The mechanics, which are worse than they sound.** Under separate charges and
transfers, refunding a charge **does not unwind a transfer you already made**.
Stripe takes the disputed amount and the dispute fee from the *platform's*
balance. So: brand funds $525, creator is paid $475, brand disputes 100 days
later, Stripe pulls $525 + ~$15 from you, and the $475 is in someone's bank
account. You are down ~$540 on a deal you earned $50 on. Eleven of those
wipes out a year of fees on a hundred deals.

What to do, in order:

1. **A `charge.dispute.created` webhook handler.** There is none. Today the
   first you would know is the Stripe balance. The handler should notify, freeze
   further release on that deal, and open a record.
2. **Contractual recourse** — [Creator Terms § 7](./creator-terms.md#7-chargebacks-and-recovery)
   and [Brand Terms § 7](./brand-terms.md#7-chargebacks). Note what § 7 does:
   where the brand got what it paid for, the loss is **Nspiire's**, not the
   creator's. That is a real cost and the right call. A creator who can have a
   payout reversed months later is a creator for whom this product has not
   removed the thing it exists to remove.
3. **Evidence assembly.** You hold an unusually strong dispute file — approved
   terms with a fingerprint, the submission, the brand's own acceptance click,
   the verified live post. Make it one button for the operator. Most platforms
   lose these disputes for want of exactly this record.
4. **ACH above a threshold.** `payment_method_types` is already
   `["card", "us_bank_account"]` and the runbook explains why. ACH debit has a
   much shorter and narrower reversal window. Consider requiring it above
   ~$2,000, which is where a single dispute stops being survivable.
5. **Answer Stripe's platform-profile question deliberately.** The runbook § 1.2
   notes Stripe asks who absorbs loss. That answer is a commercial decision,
   not a form field — and Stripe's own guidance is that a separate-charges
   platform takes it.

---

## 6. Minors

**There is no date of birth anywhere in the schema.** I grepped `onboarding.ts`
and `schema.prisma`.

A contract with a minor is voidable **at the minor's option** — including after
the brand's money has been released and spent. You would be holding the loss,
with the brand entitled to its money and no recourse against anyone.
California adds blocked-trust requirements for a minor's entertainment
earnings (15% to a Coogan account), and this roster's demographic is exactly
the one where 16-year-olds with 80,000 followers are normal.

**Launch 18+.** One DOB field at onboarding, one check before payout setup, one
line in the terms. Then do minors properly later, as a deliberate product with
guardian co-signature and trust handling, or not at all. Doing it accidentally
is the only unacceptable option.

---

## 7. Exclusivity has no category

`DealTerms.exclusivityDays` is a number of days and nothing else. An
exclusivity clause with a window and no scope is either unenforceable or,
read against the creator, a total lockout — "you may not work with anyone for
60 days." Neither is what either side means.

The Campaign Agreement needs `{{terms.exclusivityCategory}}`, so add
`exclusivityCategory: string` to `DealTermsSchema` in `src/lib/deals/terms.ts`
and — importantly — **decide whether it is material**. The comment on
`termsFingerprint()` is explicit that adding a field is a decision about
materiality rather than something that silently starts invalidating approvals.
It is material: a creator agreeing to 60 days locked out of *activewear* has
not agreed to 60 days locked out of everything. Include it in the fingerprint,
and accept that existing approvals re-fingerprint once.

Same shape of gap on usage: `usageDays` says how long, nothing says on which
media. Campaign Agreement § 6 fixes the media scope in prose by enumerating
what is in and what is out, which is enough to launch. Structure it later if
brands start buying the extras — and the paid-amplification right is the one
they will ask for first, so it is the one worth pricing.

---

## 8. Tax

You are the payor of record for every transfer out of your platform balance,
which makes information reporting yours to arrange.

- **Collection is handled.** Stripe Express onboarding collects W-9 / W-8, and
  `payoutsEnabled` already gates a creator from being paid without it.
- **Filing is a decision you have not made.** Stripe Connect can prepare and
  file 1099s for connected accounts, or you can. Pick one, configure it, and
  write down which — "we assumed Stripe did it" is how a platform discovers in
  February that nobody filed.
- **Thresholds for 2026 payments** (filed early 2027): 1099-NEC/MISC rose from
  $600 to **$2,000** under the One Big Beautiful Bill Act, inflation-adjusted
  after 2026. 1099-K's drop to $600 was cancelled; it is back to **$20,000 and
  200 transactions**. Which form applies to a Connect transfer is exactly the
  question for a CPA, and the answer changes who files and when. Verify against
  current IRS instructions — my sources here were secondary.
- **Sales tax: probably not, but confirm.** You are selling a service (and a
  SaaS subscription). Texas taxes some data-processing and SaaS. One question
  to a Texas CPA.
- **Nspiire's own revenue** is the two 5% fees and the membership. The fees are
  not creator income flowing through you, and your books should show gross fee
  revenue, not gross campaign volume. `Funding` snapshots both rates per row,
  so the ledger supports this cleanly.

---

## 9. You cannot prove anyone agreed to anything

No `termsAcceptedAt`. No `termsVersion`. No acceptance record of any kind — I
grepped for all of it. Creators are invited and set a password; brands register
at `/brand/apply`; neither flow records that anything was presented, let alone
accepted.

Everything in the three documents beside this one — the agency appointment the
money-transmitter analysis rests on, the fee, the chargeback recourse, the
roster non-circumvention, the 18+ rule, any future arbitration clause — is
**unenforceable without this**. It is the cheapest high-value item on the page.

What it needs:

- A `LegalAcceptance` table: who, which document, which version, when, from
  what IP, and the **hash of the exact text shown**. Versioned text, not a
  pointer to a page that has since changed.
- Acceptance at the gates that matter: creator password-set, brand
  registration, payout setup (the agency clause), first funding.
- **Separate acceptance** for the membership auto-renewal (§ 4) and for any
  arbitration clause. Bundled consent to those two is consent to neither.
- Re-acceptance on a material change, with the old version retained. The
  `termsApprovedFingerprint` pattern in `src/lib/deals/terms.ts` is the right
  model and is already in the codebase — reuse its shape.

The one acceptance record you *do* have is the good one:
`Deal.termsApprovedAt` + `termsApprovedFingerprint`, which is a better record
of assent to deal terms than a signature page. The gap is only the platform
terms.

---

## 10. Securing the money path

### Already right

Worth saying plainly, because it is more than most products this age have:

- **Webhook signatures verified**, multiple `v1` signatures accepted so a
  secret roll does not drop events, and a five-minute replay window.
- **Idempotency keys with no timestamp**: `acct:<creatorId>`,
  `transfer:<fundingId>`, `refund:<fundingId>:<amountCents>`. A double-click
  cannot double-pay.
- **`@unique` on `paymentIntentId`, `transferId`, `refundId`.** The database
  refuses a twin even if the code lets one through.
- **The webhook is the only thing that marks a funding paid** — not the brand's
  browser returning from Checkout. That distinction is where a lot of
  marketplaces leak money.
- **Short payments are refused and written down**, not silently accepted.
- **Terminal settled states**, append-only `DealTransition`, and corrections as
  new rows. An auditable ledger by construction.
- **Fails closed with no keys**, and every Stripe call throws before any state
  change, so a half-configured deployment cannot half-move money.
- **No card data ever touches your servers** — hosted Stripe Checkout, which
  keeps you at PCI SAQ-A. Keep it that way; the moment you build your own card
  form, your compliance burden changes category.
- **59 tests, verified by mutation** on the arithmetic that decides what people
  are paid.

### Gaps, worst first

1. **One shared operator password, no MFA, 30-day cookie.** `src/lib/auth/operator.ts`
   says this itself: the email is identity, not a second factor, and two people
   on the allowlist are indistinguishable. That single secret authorises
   releasing other people's money. Before live money this needs per-operator
   credentials and a second factor. It is the highest-severity item in this
   section — compromise of it is compromise of the entire balance.
2. **No separation of duties on release.** The same operator can create the
   funding, ask the brand to pay, and release to the creator. For a one-person
   company that is unavoidable, so compensate: alert on every release to a
   channel the operator does not control, and consider a second-approval
   requirement above a threshold.
3. **OAuth tokens stored in plaintext.** `SocialAccount.accessToken` and
   `refreshToken` are plain `String?` columns. A database read — a leaked
   connection string, a backup, a Neon console session — is live access to
   every connected creator's TikTok account. Encrypt at the application layer
   with a key that is not in `DATABASE_URL`'s blast radius.
4. **No dispute handler.** § 5.
5. **No rate limiting on any login route.** The code says so itself, in
   `src/app/login/actions.ts:16` and `src/app/creator/actions.ts:25`, and names
   the reason: an in-memory counter is useless on a serverless runtime. One
   shared operator password plus unlimited attempts is a bad pair. The fix is
   the pattern you already built for signup — `SignupAttempt` and
   `src/lib/signup/gate.ts` are a durable, auditable attempt store. Point the
   login routes at it.
6. **No alerting on the money path.** A funding stuck at `AWAITING` with a paid
   charge, a failed transfer, a dispute — each currently surfaces only if
   someone looks. The dashboard's "Agreed, nobody asked for the money" panel is
   the right instinct; extend it to the states where money is already in
   flight.
7. **`DATABASE_URL` in `.env.local` is the live production database.** Already
   in your notes as a rule, and it belongs in a security register too: one
   mistyped script against a developer shell is a production incident on other
   people's money. A read-only role for local use, and a separate URL for
   anything that writes.
8. **Backups and restore.** Not addressed anywhere I could find. The `Funding`
   table is the record of who is owed what. Confirm Neon's PITR window and
   actually test a restore once.

---

## 11. Data protection

- **Privacy policy is honest and current**, written against `tiktok/client.ts`,
  `tiktok/sync.ts` and `creators/metrics.ts` with the sources named in a
  comment. Keep that discipline; it is also what TikTok's app review checks.
- **It does not mention the money.** Once Stripe is live you are sending
  identity and bank details to Stripe and receiving tax data back. Add a
  processor paragraph naming Stripe, what goes to it, and why.
- **TDPSA.** The Texas Data Privacy and Security Act applies to you (it has no
  revenue threshold, only a small-business carve-out tied to SBA size
  standards, and that gets less comfortable as you grow). The policy's
  deletion-by-email path is a start; add the access and correction rights and a
  response window.
- **No EU/UK creators until you decide about GDPR.** If you take one, you need
  a lawful basis, a DPA with every processor, and transfer mechanics. The roster
  is US today; keep it that way deliberately rather than by accident.
- **Model inputs.** The policy says Claude receives niche, audience figures and
  guardrails but not email, contacts or deal history, and that nothing trains a
  model. Both claims are checkable in code — keep them checkable, and re-check
  them whenever an agent prompt changes.
- **Deletion versus the ledger.** A creator asking for deletion cannot take the
  funding records with them: you have tax and dispute obligations to keep them.
  Say so in the policy — deletion of profile and metrics, retention of
  transaction records for the statutory period.

---

## 12. The entity, and insurance

- **"Nspiire" is not VerMar Design LLC.** Contracting as Nspiire needs a Texas
  assumed-name (DBA) filing, or every document should read "VerMar Design LLC
  d/b/a Nspiire" as the three drafts here do.
- **Consider a separate entity** for the marketplace before live money. A
  design studio's liabilities and a marketplace's are different animals, and
  the marketplace is the one that holds other people's money.
- **Trademark.** Check "Nspiire" for conflicts before it is on contracts and a
  thousand creators' invoices.
- **Insurance.** General liability, tech E&O / professional liability, and
  cyber. A dispute over a paid-media overrun or a leaked token is what E&O and
  cyber are for, and they are cheap relative to one incident.
- **Stripe's own terms bind you too** — the Connected Account Agreement must be
  presented to creators (Express onboarding does this), and Stripe's
  restricted-business list applies to every campaign you administer.

---

## 13. The order I would do it in

Before Stripe gets production keys:

1. Fix the false Payments clause in `/terms`. Half an hour, and it is live and
   wrong today.
2. `LegalAcceptance` + acceptance at the four gates (§ 9). Half a day, and it
   is what makes everything else real.
3. DOB and an 18+ check (§ 6). An hour.
4. Per-operator credentials and MFA (§ 10.1). A day.
5. Encrypt the OAuth tokens (§ 10.3). A day.
6. Send the three drafts here, plus `funding.ts`, the `Funding` model and the
   runbook, to payments regulatory counsel for the § 2 memo. **This is the long
   pole — start it first, in parallel with all of the above.**
7. `charge.dispute.created` handler and the evidence-assembly button (§ 5).
8. Render the Campaign Agreement from terms, deterministically, onto the
   `Contract` row (§ 1). Add `exclusivityCategory` and decide its materiality
   (§ 7).
9. A CPA on 1099 filing responsibility and Texas sales tax (§ 8).
10. Entity, DBA, insurance (§ 12).

Before `BILLING_OPEN` goes true, additionally: the auto-renewal consent flow,
the consent records, online cancellation, the annual reminder (§ 4).

Keep running campaigns on the `offPlatform` path meanwhile. It is the one part
of this register that costs nothing and tells you whether any of it matters.

---

## Sources

Secondary throughout — law-firm and vendor commentary, not statutes. Verified
against primary sources before relying on any of it:

- [FTC revives click-to-cancel rulemaking (Jones Day, May 2026)](https://www.jonesday.com/en/insights/2026/05/ftc-revives-clicktocancel-rule-new-risks-for-subscription-businesses)
- [Click-to-cancel status in 2026](https://churnfree.com/blog/ftc-click-to-cancel-rule/)
- [California's ARL after AB 2863 (Dto Law)](https://dtolaw.com/news/californias-automatic-renewal-law-new-requirements-businesses-should-know-about/)
- [Agent of the payee: federal registration or state licensing](https://forterisrisk.com/guides/agent-of-the-payee)
- [Money transmitter rules for marketplaces: agent of payee](https://www.mannypay.io/beyond-the-swipe/industries/marketplaces/money-transmitter-licenses-for-marketplaces-agent-of-payee-rules/)
- [Marketplaces, payment facilitators and money transmission (Shipkevich)](https://www.shipkevich.com/marketplaces-payment-facilitators-money-transmission/)
- [16 CFR Part 255, Endorsement Guides (govinfo)](https://www.govinfo.gov/content/pkg/CFR-2026-title16-vol1/xhtml/CFR-2026-title16-vol1-part255.html)
- [FTC Endorsement Guides: what people are asking](https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking)
- [Risk and liability management with Connect (Stripe)](https://docs.stripe.com/connect/risk-management)
- [Disputes on Connect platforms (Stripe)](https://docs.stripe.com/connect/disputes)
- [Refunds and disputes on a marketplace (Stripe)](https://docs.stripe.com/connect/marketplace/tasks/refunds-disputes)
- [1099 reporting thresholds for 2026 (OnPay)](https://onpay.com/insights/1099-reporting-threshold-updates/)
- [The $2,000 1099-NEC threshold](https://www.sdocpa.com/1099-nec-2000-threshold/)
