import Link from "next/link";
import { arch } from "@/components/Button";
import { LogoMark } from "@/components/Logo";
import { HOUSE_LINE, membershipPrice } from "@/lib/creators/standing";

/**
 * What happens after "Get Nspiired" — the four steps, before the password box.
 *
 * The front page sells in one line, and one line is not enough to tap a
 * sign-in form with. A creator who has never heard of us needs to know what
 * they are being asked to join before they are asked for a password: that
 * they set their own prices, that brands come to them as posted calls, and
 * that nobody books them without their yes. That is this page, and then the
 * door.
 *
 * Four steps because four is what the product actually does — register, price,
 * browse, match — and each one is a real surface you can point at. No fifth
 * step about payouts or analytics: a step that describes something a creator
 * cannot do yet is a promise, not an instruction.
 *
 * PUBLIC. It lives under /creator/ with the signed-in pages but has to be
 * reachable with no cookie at all, so it is listed in PUBLIC_PATHS in
 * src/proxy.ts — without that entry the gate bounces every visitor straight
 * to the login form this page exists to explain. It holds nothing but copy.
 */

export const metadata = {
  title: "Get Nspiired",
  description:
    "How Nspiire works for creators: register, set your prices, browse campaign calls, match with a campaign.",
};

/**
 * The steps, as directives. Each title is the verb the creator performs, and
 * the body says what they do and what it gets them — written as instruction
 * rather than description, because this is a set of directions and not a
 * feature list.
 */
const STEPS = [
  {
    title: "Register",
    body: `Your name, your handle and the size of your audience. That is the whole application, it takes about a minute, and a person reads it rather than a filter. Joining is free: Free browses the public calls, Paid (${membershipPrice()} a month) opens the full brief, and with ${HOUSE_LINE} you're Pro — everything, for free.`,
  },
  {
    title: "Set your prices",
    body: "Name your rate for each thing you make, and set the floor nobody negotiates you below. Your numbers travel with every deal, so you are never talking money from nothing.",
  },
  {
    title: "Browse campaign calls",
    body: `Brands post what they are looking for, with the pay band on the card. You see the calls that fit what you make, and you raise your hand on the ones you want — each campaign says the audience it needs, which is usually ${HOUSE_LINE}.`,
  },
  {
    title: "Match with a campaign",
    body: "When the brand picks you back, it becomes a deal — terms, deliverables and dates in one place. Nothing is agreed until you say yes to it.",
  },
] as const;

export default function CreatorStartPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-5 py-12 sm:py-16">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <h1 className="mt-8 text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">
        Brands want to partner with you.
      </h1>
      <p className="mt-4 text-lg leading-snug text-neutral-500 sm:text-xl">
        Here is how that works, start to finish.
      </p>

      {/* An ordered list, not four divs: the order is the meaning here, and a
          screen reader should say "1 of 4" without being told to. The markers
          are drawn by hand so they can carry the accent and sit on the same
          baseline as the title at every size. */}
      <ol className="mt-12 flex flex-col gap-10">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-5">
            <span
              aria-hidden
              className="shrink-0 pt-1 text-xl font-semibold tabular-nums sm:text-2xl"
              style={{ color: "var(--logo-accent)" }}
            >
              {i + 1}
            </span>
            <div>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {step.title}
              </h2>
              <p className="mt-2 text-base leading-relaxed text-neutral-600 sm:text-lg dark:text-neutral-300">
                {step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>

      {/* The door, and the truth about it in the same breath. Anyone can
          apply; not everyone gets in. Saying so here rather than after the
          form is the difference between a wait someone expects and a wait
          that feels like being ignored. */}
      <div className="mt-14 border-t border-neutral-200 pt-10 dark:border-neutral-800">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link
            href="/creator/apply"
            className={arch("primary", "lg", "w-full max-w-[16rem] sm:w-auto")}
          >
            Register
          </Link>
          <Link href="/campaigns" className="text-base underline underline-offset-4">
            See the campaign calls
          </Link>
        </div>
        <p className="mt-6 text-base leading-relaxed text-neutral-500">
          Anyone can apply, whatever size you are. A person reads every
          application, and we take on creators we think we can get paid work —
          so it is a day or two, and it is sometimes a no.
        </p>
        <p className="mt-3 text-base text-neutral-500">
          Already have an account?{" "}
          <Link href="/creator/login" className="underline underline-offset-4">
            Sign in
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
