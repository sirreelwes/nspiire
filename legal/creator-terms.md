# Creator Terms — the money clauses

Between **VerMar Design LLC d/b/a Nspiire** and the creator. These are the
clauses the current `/terms` page does not have, plus the one it has and has
wrong. Everything in `src/app/terms/page.tsx` that is *not* about money stays
as written — it is good, and the "You stay in control" section is the best
paragraph in the document.

> ### ⛔ Replace this, before Stripe has keys
>
> The deployed Payments section says:
>
> > *"It does not hold, receive, or transmit your money — funds move directly
> > between you and the brand."*
>
> Under the funding design that is **false**, and falsely in the direction that
> matters. With separate charges and transfers the brand's card is charged to
> Nspiire's *own* Stripe platform account; the money sits in Nspiire's platform
> balance; and a transfer out of that balance is what pays the creator. Stripe
> is the custodian, not the counterparty. Nspiire receives the creator's money
> and then transmits it.
>
> Two things follow. A false statement about money handling in your own terms
> is an FTC Act § 5 problem on its own. And it is the *opposite* of the
> sentence you need: the agent-of-payee exemption works by the payee appointing
> you, in writing, to receive payment on their behalf. A term denying you
> receive their money is a term disclaiming the exemption you are relying on.
>
> § 3 below is the replacement.

---

## 3. Nspiire collects your money for you

**You appoint Nspiire as your agent to receive payment.** When you accept a
campaign through Nspiire, you appoint Nspiire — and Stripe, Inc. as Nspiire's
payment processor — as your limited agent for the sole purpose of receiving
the brand's payment for that campaign on your behalf, and paying it on to you.

**A brand that pays Nspiire has paid you.** The brand's obligation to pay you
for a campaign is discharged in full the moment Nspiire receives the money,
whether or not it has yet reached your bank account. If Nspiire fails to pay
you on, that is Nspiire's debt to you, not the brand's — you have no further
claim against the brand, and we have no defence against you.

**Where the money is in the meantime.** It is held at Stripe from the moment
the brand is charged until it is transferred to your Stripe account. Nspiire
does not take it into its own bank account, does not invest it and does not
lend it. It is not held in a segregated trust account, and it is not insured.

**What this appointment is not.** It is not authority to negotiate for you, to
accept terms for you, to sign anything for you, or to settle a claim for you.
Nothing is accepted and no money moves without your approval. This agency is
about receiving a payment, nothing else.

**You may end it** for any campaign that has not yet been funded, by declining
the campaign. For a campaign already funded, the appointment lasts until the
money has been paid out or returned.

> *Required for the exemption this clause exists to secure. Each point is a
> condition at least one state attaches: the appointment in writing, the
> payment-to-agent-is-payment-to-payee rule, and the limit on scope. See
> [compliance.md § 2](./compliance.md#2-money-transmission--the-one-that-can-stop-launch).*

## 4. What Nspiire charges you

**5% of each campaign fee, taken from your payout.** A $500 campaign pays you
$475. The campaign figure you approve is always what you are owed *before* this
charge, and your payout screen shows both numbers before you approve anything.

We also charge the brand 5%, added on top of their bill rather than taken out
of your fee. You are told this because a creator has a right to know what the
other side of the table is paying, but it is not deducted from you.

**Nothing on a kill fee.** If a brand rejects your work after using up its
revision rounds, you receive the full {{killFeePct}}% kill fee with no Nspiire
charge of any kind.

**The rate is fixed when a campaign is funded.** Each funded campaign records
the rate that applied to it. If we ever change the rate, campaigns already
funded keep the rate you were shown. We will tell you in the app before a new
rate applies to anything.

## 5. Membership

Nspiire is **free, permanently, for any creator whose synced audience clears
the house line** — currently {{HOUSE_LINE}}. If you clear it you are never
charged, and if you grow into it after paying, we tell you in the app. We do
not cancel your subscription for you: that stays yours to do, and we say so.

Below the line, membership is **{{membershipPrice}} per month**, and the
following are all true and are stated here because a subscription is where
trust is most easily lost:

- **It recurs monthly until you cancel.** You will be shown the price, the
  billing period and the fact that it renews, and you will tick a box agreeing
  to the renewal separately from agreeing to anything else, before any card is
  charged.
- **You can cancel online, at any time, in the app** — the same place you
  signed up, in no more steps than it took, with no phone call, no email and no
  retention interview you cannot click past.
- **We will remind you annually** that it is still running, and give you at
  least 7 and no more than 30 days' notice before any price increase.
- **Membership is the door, not a deal.** It lets you put yourself in front of
  brands. It does not buy you work, and it cannot talk a brand into taking
  someone whose audience the campaign asked not to see. Every campaign sets its
  own audience, and paying us does not change that.

> *ROSCA, California's Automatic Renewal Law (Bus. & Prof. Code §§ 17600–17606,
> as amended by AB 2863) and roughly 30 other state ARLs. `BILLING_OPEN` is
> `false` today, so none of this is live — which is exactly why it is cheap to
> get right now. See [compliance.md § 4](./compliance.md#4-the-membership-subscription).*

## 6. Taxes

You are an independent contractor, not an employee, and nothing in these terms
or in any campaign makes you one. We withhold nothing. You are responsible for
your own income and self-employment tax.

Stripe collects your tax details (Form W-9, or W-8 if you are outside the US)
as part of payout setup, and you cannot be paid until it has them. Where the
law requires an information return for what you were paid through Nspiire, it
will be issued to the address and taxpayer number you gave Stripe. Keep them
current; a payout can be held if they are stale.

## 7. Chargebacks and recovery

A brand's bank can reverse a card payment for up to about 120 days after it was
made — sometimes after you have already been paid. If that happens on one of
your campaigns:

- **We will tell you the same day we learn of it**, with what the brand's bank
  said.
- **We will contest it** with the record we hold: the terms you approved, the
  work you delivered, the brand's acceptance, and the live post.
- **Where the brand received the work it paid for, the loss is ours, not
  yours.** We will not take it out of your payout and we will not reduce a
  future one to recover it.
- **Where the reversal is because you did not deliver, or the work was not
  yours**, you owe us what we paid you for it, and we may set it off against
  future payouts. We will tell you first and show you the arithmetic.

> *Without this clause the loss falls entirely on Nspiire by default: under
> separate charges and transfers, refunding a charge does not unwind a transfer
> already made. See [compliance.md § 5](./compliance.md#5-chargebacks).*

## 8. You must be 18

Nspiire is for creators aged 18 or over. If you are under 18 we cannot contract
with you, cannot pay you, and your parent or guardian must contract on your
behalf under a separate arrangement we do not offer today.

> *Not a policy preference. A minor's contract is voidable at the minor's
> option — including after a brand's money has been released and spent, which
> would leave Nspiire holding the loss with no recourse. California adds
> blocked-trust requirements for a minor's entertainment earnings on top. The
> schema has no date of birth field at all today. See
> [compliance.md § 6](./compliance.md#6-minors).*

## 9. Disputes with us

Governed by Texas law. Before filing anything, raise it with us in writing at
wes@vermardesign.com and give us 30 days.

> *If you want arbitration and a class-action waiver, counsel has to draft them
> and they have to be conspicuous and separately acknowledged at sign-up, with
> the acceptance recorded. There is no terms-acceptance record in the schema
> today — see [compliance.md § 9](./compliance.md#9-you-cannot-prove-anyone-agreed-to-anything).
> A buried arbitration clause is worse than none: unenforceable, and evidence
> of how the rest was presented.*
