# Campaign Agreement — template

The contract for one deal. **Between the brand and the creator.** Nspiire is
named in it as payment agent and administrator, and is deliberately *not* a
party — see [compliance.md § Who contracts with whom](./compliance.md#1-who-contracts-with-whom).

Every `{{field}}` below resolves from data the app already holds. Nothing in
this template needs a figure a human retypes, which is the point: a contract
whose numbers are typed twice is a contract that will one day disagree with
the money.

| Merge field | Source |
| --- | --- |
| `{{brand.name}}` `{{brand.entity}}` `{{brand.address}}` | `BrandAccount` — **`entity` and `address` do not exist yet** |
| `{{creator.name}}` `{{creator.address}}` | `Creator` — **`address` does not exist yet** |
| `{{deal.amount}}` | `Funding.amountCents` (snapshot), via `formatMoney()` |
| `{{deal.charged}}` `{{deal.net}}` | `dealSplit()` in `src/lib/money/funding.ts` |
| `{{terms.format}}` `{{terms.deliverables}}` | `DealTerms` — `src/lib/deals/terms.ts` |
| `{{terms.usageDays}}` | `DealTerms.usageDays` (`0` = organic only, `null` = **must not render**) |
| `{{terms.exclusivityDays}}` | `DealTerms.exclusivityDays` |
| `{{terms.exclusivityCategory}}` | **does not exist yet** — see compliance.md § 7 |
| `{{terms.platforms}}` | `CallApplication.platforms`, or the deal's platform |
| `{{revisionRounds}}` `{{reviewDays}}` `{{killFeePct}}` `{{liveWindowDays}}` | the constants in `src/lib/money/funding.ts` |
| `{{fingerprint}}` | `Deal.termsApprovedFingerprint` |
| `{{approvedAt}}` | `Deal.termsApprovedAt` |
| `{{fundedAt}}` `{{paymentIntentId}}` | `Funding` |

---

## Campaign Agreement

**Campaign:** {{call.title}} · **Reference:** {{deal.id}}

**Brand:** {{brand.entity}}, of {{brand.address}} ("Brand")
**Creator:** {{creator.name}}, of {{creator.address}} ("Creator")

**Administrator:** VerMar Design LLC d/b/a Nspiire ("Nspiire"), which is not a
party to this Agreement and administers it under separate terms each of the
Brand and the Creator has accepted.

### 1. How this Agreement was formed

This Agreement came into existence without either side signing a document, and
both sides are entitled to know exactly how:

1. The Creator approved the material terms in § 2 on **{{approvedAt}}**. That
   approval is recorded against a fingerprint of those exact terms,
   `{{fingerprint}}`. If any material term changes, the approval is void and
   the Creator must approve again before anything proceeds.
2. The Brand funded the Campaign in full on **{{fundedAt}}**
   (`{{paymentIntentId}}`), having been shown the same terms and the total
   charge.

Those two acts are the offer and the acceptance. Both are timestamped and
neither can be altered afterwards.

### 2. The material terms

| | |
| --- | --- |
| Deliverable | {{terms.format}} |
| Platform(s) | {{terms.platforms}} |
| What is being made | {{terms.deliverables}} |
| Fee to the Creator | **{{deal.amount}}** |
| Usage window | {{terms.usageDays}} days from first posting |
| Exclusivity | {{terms.exclusivityDays}} days, {{terms.exclusivityCategory}} only |
| Posting window | {{call.postingWindow}} |

The Brand is charged **{{deal.charged}}** — the fee above plus Nspiire's 5%
brand-side service charge. The Creator receives **{{deal.net}}** — the fee
above less Nspiire's 5% creator-side service charge. Neither service charge is
part of this Agreement; each is owed to Nspiire under that party's own terms
with Nspiire, and is shown here only so that no figure on anyone's screen is
unexplained.

### 3. The money, and when it moves

**The Brand's money leaves the Brand before the Creator makes anything.** It
is held at Stripe, Inc. from the moment it is charged. The Creator is not
permitted to begin work, and the app will not let them, until it is.

The Creator is paid **in full on acceptance of the deliverable and the post
going live**. There is no invoice, no net-30, and no condition on the post's
performance. Views, engagement, conversions and sales are not conditions of
payment and are not warranted by the Creator.

If this Agreement ends before a post goes live, the money returns to the Brand
in full, Nspiire's brand-side charge included — with one exception, § 5.

### 4. Review and revisions

The Creator submits the deliverable. The Brand then has **{{reviewDays}}
business days** on each submission to accept it or to ask for changes, and may
ask for changes **{{revisionRounds}} times**.

A submission the Brand does not answer within {{reviewDays}} business days is
not thereby accepted — but the Brand has had its chance, and § 5 applies.

### 5. Kill fee

If the Brand has used its {{revisionRounds}} rounds of changes and still has
not accepted, or has let a submission sit past the review window, the Creator
is owed **{{killFeePct}}% of {{deal.amount}}** and the Brand is refunded the
rest, including Nspiire's brand-side charge in full. Nspiire takes no service
charge of any kind on a kill fee.

The Creator keeps all rights in unaccepted work. The Brand receives no licence
to it. A kill fee pays for work done; it does not buy content.

### 6. What the Creator grants, and what the Creator keeps

**The Creator owns the content.** Nothing here assigns copyright, and the
Creator waives no moral or attribution rights.

For **{{terms.usageDays}} days from first posting**, the Creator grants the
Brand a non-exclusive, worldwide, royalty-free licence to use the content
delivered under this Agreement:

- on the Brand's own organic social accounts, website and email;
- in the Brand's owned retail and trade-show display.

That licence does **not** include, and the Brand must not do without a further
written agreement and further payment:

- **paid promotion of any kind** — boosting, dark posts, Spark Ads, allowlisting,
  whitelisting, or running the content as an advertisement on any platform;
- broadcast, cinema, out-of-home, print or packaging;
- use after the window closes;
- editing that changes the meaning of what the Creator said, or that removes a
  disclosure required by § 7;
- sub-licensing to a retailer, distributor or affiliate.

If `{{terms.usageDays}}` is **0**, the licence is organic only: the Brand may
repost and share, and may not retain or re-use the content once the Creator
takes it down.

Paid amplification is listed first and named five ways on purpose. It is the
single most common way a creator discovers, after the fact, that a $500
organic post became a six-month ad campaign.

### 7. Disclosure — both sides have a duty here

The Creator will disclose this paid relationship **clearly and conspicuously
in the post itself**: `#ad` or `#sponsored` in the caption, at the start rather
than buried; spoken or on-screen in video; never only in a profile bio, never
only behind a "more" expander, and never only in a platform's own
paid-partnership toggle.

The Brand will not ask the Creator to remove, soften, relocate or obscure that
disclosure. An instruction to do so is void, and the Creator may refuse it
without losing any right to payment under this Agreement.

The Creator will not make a claim about the product they have not actually
experienced, and will not state a result the Brand has not substantiated. The
Brand will give the Creator, in writing, any claim the Brand requires and the
substantiation behind it.

Both sides are independently liable to the FTC for an undisclosed paid
endorsement, and the Brand carries a duty to *monitor* as well. Nspiire checks
every post it can reach for a disclosure marker and reports what it finds, to
both sides. That report is not legal advice and does not transfer either
party's duty; it exists so that neither side's first notice of a problem is a
letter.

### 8. The post stays up

The Creator will keep the post live for **{{liveWindowDays}} days**. Taking it
down earlier is a breach of this Agreement, and Nspiire records it.

It does not trigger a clawback. Money paid for work delivered is not reversed
here, and nothing in this Agreement permits the Brand or Nspiire to recover a
released payment on this ground.

### 9. Independent contractor

The Creator performs as an independent contractor. This is not employment, not
a partnership, not a joint venture and not an agency. The Creator controls how
the work is made, uses their own equipment, and is responsible for their own
taxes. Neither side may hold itself out as able to bind the other.

### 10. Confidentiality

Each side will keep the other's non-public commercial information confidential
— unreleased products, pricing, the terms of this Agreement — for two years.
Neither side is restrained from saying publicly that the Campaign happened, and
nothing here overrides § 7.

### 11. What each side promises

**The Creator** promises: the accounts are theirs and were grown without
purchased followers or engagement; the content will be their own original work;
it will not infringe anyone's copyright; music, footage and fonts in it are
licensed for the use granted in § 6; and no third party has a prior exclusive
claim that this Agreement would breach.

**The Brand** promises: it has the right to the products, trademarks and claims
it supplies; those products are safe and lawfully sold; and the money it funded
is its own, lawfully held.

### 12. Liability

Neither side is liable to the other for lost profits, lost revenue or indirect
loss. Each side's total liability under this Agreement is capped at
{{deal.amount}} — **except** for a breach of § 6 (use beyond the licence),
§ 7 (disclosure), or an infringement or safety claim under § 11, where the cap
does not apply.

Each side indemnifies the other against third-party claims arising from its own
breach of § 7 or § 11.

### 13. If something goes wrong

Nspiire will look at the facts it holds — the terms, the approval, the
submissions, the review clock, the verification record — and tell both sides
what it sees. That is administration, not arbitration, and Nspiire's reading
binds nobody.

Neither side may bring a claim against the other over this Agreement until 30
days after raising it in writing through Nspiire. Disputes are then governed by
the law of the State of Texas and heard in {{dispute.forum}}.

### 14. The whole of it

This Agreement, and the terms each party has with Nspiire, are the entire
agreement about this Campaign. A purchase order, an email, a brand's standard
influencer terms or a platform's boilerplate does not vary it unless both
parties approve the variation in Nspiire, which produces a new fingerprint and
requires the Creator to approve again.

---

*Document automation, not legal advice. Reviewed by counsel on ______ for
______ (states / countries). Template version `{{template.version}}`.*
