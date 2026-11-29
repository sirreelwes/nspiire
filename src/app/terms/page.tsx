import type { Metadata } from "next";
import { LegalPage, Section } from "@/app/legal-ui";

export const metadata: Metadata = {
  title: "Terms of Service · Nspiire",
  description: "The terms you agree to when you use Nspiire.",
};

/**
 * Written to match what the code actually does with money. The Payments
 * section said, until 28 November 2026, that Nspiire "does not hold, receive,
 * or transmit your money" — which was false under the funding design and false
 * in the direction that matters. With separate charges and transfers the
 * brand's card is charged to Nspiire's own Stripe platform account, the money
 * sits in Nspiire's platform balance, and a transfer out of that balance pays
 * the creator. Stripe is the custodian; the balance is ours.
 *
 * It was also the opposite of the clause needed: the agent-of-payee exemption
 * in state money transmitter law works by the PAYEE appointing you, in
 * writing, to receive payment on their behalf. A term denying we receive their
 * money disclaimed the exemption the whole design exists to earn.
 *
 * So the section now does the appointment, says where the money actually is,
 * and states the fee — which it had never mentioned at all. The reasoning and
 * the full draft are in legal/creator-terms.md; the regulatory picture is in
 * legal/compliance.md. Change the money flow, change this page.
 *
 * Sources of truth for the claims below:
 *   src/lib/money/funding.ts    the fee, the split, the kill fee
 *   src/lib/money/stripe.ts     where the money sits and how it moves
 *   stripe-runbook.md §0, §4    the two-sided fee, walked end to end
 */
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="28 November 2026">
      <Section heading="Who these terms are with">
        <p>
          Nspiire is operated by VerMar Design LLC (&ldquo;we&rdquo;). By creating
          an account or using the service you agree to these terms. If you do not
          agree, do not use Nspiire. Questions: wes@vermardesign.com.
        </p>
      </Section>

      <Section heading="What Nspiire does">
        <p>
          Nspiire is a place where brands post campaigns looking for creators
          to work with, and where creators find those campaigns and put
          themselves forward. Brands can also search the creators on Nspiire
          and ask to work with one. Nspiire recommends rates based on your own
          audience metrics and the rate card you set, and tracks deals through
          to payment.
        </p>
        <p>
          Nspiire acts on your instructions. It is not your legal representative,
          your accountant, or your lawyer, and it does not negotiate, accept
          terms or sign anything for you.
        </p>
        <p>
          There is exactly one thing it is your agent for, and it is a narrow
          one: receiving a brand&rsquo;s payment on your behalf so it can be
          paid on to you. That appointment, and its limits, are set out under{" "}
          <a href="#payments" className="underline underline-offset-4">
            Payments
          </a>
          .
        </p>
      </Section>

      <Section heading="You stay in control">
        <p>
          Nothing is sent to a brand, no terms are accepted, no contract is issued,
          and no money moves without your explicit approval. Two approval gates
          cannot be switched off: anything outside the guardrails you set, and
          anything involving money. That is a property of the product, not a
          setting.
        </p>
        <p>
          Rates and terms Nspiire recommends are suggestions based on your figures
          and on comparable closed deals. They are not valuations, and they are not
          a promise of what a brand will pay. Every deal you accept is your
          decision.
        </p>
      </Section>

      <Section heading="Your account and your content">
        <p>
          You are responsible for the accuracy of what you enter — your rate card,
          your guardrails, and any metrics you enter by hand. You keep ownership of
          your content and your data. You grant us only the permission needed to
          operate the service for you.
        </p>
        <p>
          Keep your login secure. Tell us promptly if you believe someone else has
          access to your account.
        </p>
      </Section>

      <Section heading="Connected platforms">
        <p>
          If you connect a platform account such as TikTok, you authorise us to
          read the data described in our{" "}
          <a href="/privacy" className="underline underline-offset-4">
            Privacy Policy
          </a>
          . You can disconnect at any time. Your use of those platforms remains
          governed by their own terms.
        </p>
      </Section>

      <Section heading="Payments">
        <p>
          When a campaign is funded through Nspiire, the brand&rsquo;s money is
          charged before you make anything and is held at our payment provider,
          Stripe, until your post is live. You are not asked to work on spec, and
          the brand does not pay for a post that did not happen.
        </p>
        <p>
          <strong className="font-medium">You appoint us to collect it for
          you.</strong> For that purpose only, you appoint Nspiire &mdash; and
          Stripe as our processor &mdash; as your limited agent to receive the
          brand&rsquo;s payment on your behalf and pay it on to you. A brand that
          has paid us has paid you: its obligation to you is discharged the
          moment we receive the money, whether or not it has reached your bank
          yet. If we then fail to pay you on, that is our debt to you and we have
          no defence against you.
        </p>
        <p>
          That appointment is about receiving a payment and nothing else. It is
          not authority to negotiate, accept terms, sign, or settle a claim for
          you. While the money is in flight it sits at Stripe; we do not take it
          into our own bank account, invest it, or lend it. It is not held in a
          segregated trust account and it is not insured.
        </p>
        <p>
          <strong className="font-medium">What we charge.</strong> 5% of a
          campaign fee, deducted from your payout &mdash; a $500 campaign pays you
          $475. We charge the brand 5% as well, added on top of their bill rather
          than taken out of your fee. You are shown both figures before you
          approve anything, each funded campaign keeps the rate that applied to
          it, and we take nothing at all on a kill fee.
        </p>
        <p>
          Money that moves another way &mdash; a bank transfer direct from the
          brand, say &mdash; is only recorded by us, and we mark it as recorded
          rather than confirmed. Nothing above applies to it.
        </p>
      </Section>

      <Section heading="Availability and liability">
        <p>
          The service is provided as-is. We do not guarantee uninterrupted
          availability, and we do not guarantee that any brand will respond, agree
          terms, or pay. To the extent the law allows, we are not liable for lost
          deals, lost income, or indirect losses arising from your use of Nspiire.
        </p>
      </Section>

      <Section heading="Ending it">
        <p>
          You may stop using Nspiire and request deletion of your data at any time
          — see the Privacy Policy. We may suspend an account that is being used
          unlawfully or in a way that endangers the service or other users.
        </p>
      </Section>

      <Section heading="Governing law">
        <p>These terms are governed by the laws of the State of Texas, United States.</p>
      </Section>
    </LegalPage>
  );
}
