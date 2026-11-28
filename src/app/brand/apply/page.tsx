import Link from "next/link";
import { Agree } from "@/components/Agree";
import { LogoMark } from "@/components/Logo";
import { ALERT, FIELD, SOLID } from "@/components/console-ui";
import { FormGate } from "@/components/FormGate";
import { brandApply } from "../actions";

export const dynamic = "force-dynamic";

const field = FIELD;

const MESSAGES: Record<string, string> = {
  terms:
    "Tick the box to say you agree to the privacy policy. We keep a record of it.",
  missing: "Company and contact name are both needed.",
  email: "Enter a valid work email.",
  short: "Use at least 12 characters.",
  exists: "You're already on the list with that email — sign in instead.",
  // One message for every bot check, never the name of the one that fired:
  // telling a machine which field caught it is a free lesson in what to leave
  // alone next time. A person reads a way through instead of a dead end.
  blocked:
    "That didn't go through. Try once more — and if it happens again, email wes@vermardesign.com and we'll put you on the list ourselves.",
  throttled:
    "Several sign-ups have come from your connection in the last hour. Give it a little while, or email wes@vermardesign.com.",
};

/**
 * The interest list, not a checkout.
 *
 * The pricing copy is gone on purpose. What earns its place instead is what
 * the brand is looking for: while the roster is small that answer is the most
 * valuable thing on the page, because it says which creators to go and recruit.
 */
export default async function BrandApplyPage(
  props: PageProps<"/brand/apply">,
) {
  const { error } = await props.searchParams;

  return (
    <main className="console flex-1">
      <div className="mx-auto w-full max-w-md px-5 py-12">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <h1 className="mt-8 font-display text-4xl font-medium leading-[1.05] tracking-tight sm:text-5xl">
        Tell us who you&apos;re looking for
      </h1>
      <p className="mt-3 text-base leading-snug text-[var(--ink-soft)]">
        Nspiire represents creators and handles their deals end to end. Join the
        interest list and we&apos;ll come to you when we have someone who fits —
        or sooner, if you tell us what you need.
      </p>

      {typeof error === "string" && MESSAGES[error] && (
        <p className={`mt-6 ${ALERT}`}>
          {MESSAGES[error]}
        </p>
      )}

      <form action={brandApply} className="mt-8 flex flex-col gap-4">
        <FormGate retry={typeof error === "string"} />
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Company</span>
          <input name="companyName" required autoFocus className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Your name</span>
          <input name="contactName" required className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Work email</span>
          <input name="email" type="email" autoComplete="username" required className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Website</span>
          <input name="website" placeholder="https://" className={field} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Who are you looking for?</span>
          <textarea
            name="lookingFor"
            rows={3}
            placeholder="Wine and food creators in the US, ideally people who actually cook or taste on camera."
            className={field}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className="text-base font-medium">Budget per campaign</span>
            <input name="budgetRange" placeholder="$2k–$10k" className={field} />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-base font-medium">When</span>
            <input name="timing" placeholder="Q1, or ongoing" className={field} />
          </label>
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Password</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            className={field}
          />
          <span className="text-sm text-[var(--ink-soft)]">At least 12 characters.</span>
        </label>
        <Agree documents={["PRIVACY_POLICY"]} />
        <button type="submit" className={`${SOLID} mt-2 w-full`}>
          Join the interest list
        </button>
      </form>

      <p className="mt-8 text-sm text-[var(--ink-soft)]">
        There&apos;s nothing to pay. We&apos;ll tell you if that ever changes.
      </p>
      <p className="mt-3 text-sm text-[var(--ink-soft)]">
        Already on the list?{" "}
        <Link href="/brand/login" className="underline underline-offset-4">
          Sign in
        </Link>
        .
      </p>
      </div>
    </main>
  );
}
