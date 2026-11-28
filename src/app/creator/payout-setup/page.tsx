import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { Agree } from "@/components/Agree";
import { requireCreator } from "@/lib/auth/creator";
import { hasAccepted } from "@/lib/legal/record";
import { startPayoutSetup } from "../actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Getting paid · Nspiire" };

/**
 * The appointment, asked for on its own.
 *
 * A page rather than a checkbox beside the button on /creator, for a reason
 * that is legal and not cosmetic: the agent-of-payee exemption in state money
 * transmitter law turns on the PAYEE's own written appointment of the agent.
 * The record worth having is "was shown this clause, on the day they set up
 * getting paid, and agreed to it" — not "accepted terms that contained it
 * months ago". See legal/compliance.md § 2.
 *
 * It is also simply the honest place to say it. This is the one moment a
 * creator is handing somebody else the right to receive their money, and it
 * deserves more than a line under a button.
 *
 * Nobody is sent here by a link. startPayoutSetup() redirects here when the
 * appointment is missing, so the gate cannot be walked around by posting to
 * the action directly — the check lives in the action, and this page only
 * collects what the action requires.
 */
export default async function PayoutSetupPage() {
  const creator = await requireCreator();

  // Already given, and still current. Nothing to ask, so don't ask again —
  // sending somebody back through a consent they have already given teaches
  // them to click past it.
  if (await hasAccepted({ creatorId: creator.id }, "PAYMENT_AGENCY")) {
    redirect("/creator");
  }

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-5 py-14">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <h1 className="mt-10 font-display text-4xl font-medium leading-[1.05] tracking-tight">
        One thing before you set up getting paid.
      </h1>

      <div className="mt-6 flex flex-col gap-4 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
        <p>
          When a brand funds a campaign, the money is charged to them before you
          make anything and is held at Stripe until your post is live. To collect
          it for you, we need you to appoint us to.
        </p>
        <p>
          <strong className="font-medium text-neutral-900 dark:text-neutral-100">
            A brand that has paid us has paid you.
          </strong>{" "}
          Their obligation to you is discharged the moment we receive the money,
          whether or not it has reached your bank yet. If we then fail to pay you
          on, that is our debt to you &mdash; and we have no defence against you.
        </p>
        <p className="text-neutral-500">
          That is all this is. It is not permission to negotiate, accept terms,
          sign anything or settle a claim for you &mdash; nothing moves without
          your approval, which has not changed. While the money is in flight it
          sits at Stripe: not in our bank account, not invested, not lent, and
          also not in a trust account and not insured.
        </p>
      </div>

      <form action={startPayoutSetup} className="mt-8 flex flex-col gap-4">
        <Agree documents={["PAYMENT_AGENCY"]}>
          I appoint Nspiire to receive a brand&rsquo;s payment on my behalf, as
          described here and under{" "}
          <Link
            href="/terms#payments"
            target="_blank"
            className="underline underline-offset-4"
          >
            Payments
          </Link>{" "}
          in the Terms of Service.
        </Agree>
        <button type="submit" className={arch("primary", "md", "w-full")}>
          Agree and continue to Stripe
        </button>
      </form>

      <p className="mt-6 text-sm text-neutral-500">
        Stripe collects your identity and bank details and holds them. We store a
        reference to an account that is yours, and never see a bank number.
      </p>

      <p className="mt-8 text-sm">
        <Link href="/creator" className="underline underline-offset-4">
          Back
        </Link>
      </p>
    </main>
  );
}
