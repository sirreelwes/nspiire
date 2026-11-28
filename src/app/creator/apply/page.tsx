import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { FormGate } from "@/components/FormGate";
import { HOUSE_LINE, membershipPrice } from "@/lib/creators/standing";
import { creatorApply } from "../actions";

export const dynamic = "force-dynamic";

const field =
  "rounded-xl border border-neutral-300 px-4 py-3.5 text-base dark:border-neutral-700 dark:bg-neutral-900";

const MESSAGES: Record<string, string> = {
  missing: "Your name and your handle are both needed.",
  email: "Enter an email you actually read.",
  short: "Use at least 12 characters.",
  exists: "There's already an account on that email — sign in instead.",
  // Only ever shown when somebody has CONNECTED that account, not merely
  // typed it — a claim no longer locks anybody out. See creatorApply.
  handle:
    "Somebody has already connected that account here. Sign in, or email us if it's yours.",
  // One message for every bot check, never the name of the one that fired —
  // telling a machine which field caught it is a free lesson in what to leave
  // alone next time. Same rule as /brand/apply.
  blocked:
    "That didn't go through. Try once more — and if it happens again, email wes@vermardesign.com and we'll put you on the list ourselves.",
  throttled:
    "Several sign-ups have come from your connection in the last hour. Give it a little while, or email wes@vermardesign.com.",
};


const PLATFORMS: [string, string][] = [
  ["TIKTOK", "TikTok"],
  ["INSTAGRAM", "Instagram"],
  ["YOUTUBE", "YouTube"],
  ["X", "X"],
  ["TWITCH", "Twitch"],
  ["SNAPCHAT", "Snapchat"],
  ["FACEBOOK", "Facebook"],
  ["OTHER", "Somewhere else"],
];

/**
 * Step one of the four, made real.
 *
 * /creator/start tells a creator to register, so there has to be somewhere to
 * do it. This is that page: five answers and a password, which is everything
 * an operator needs to decide and nothing they don't.
 *
 * It asks nothing about what they make or what they charge. Those are step
 * two, they belong to a creator who is already in, and a sign-up form that
 * opens with a rate negotiation is how you lose the person you were trying to
 * recruit. The follower count is here anyway because it is half of the
 * judgement an operator is about to make, and asking for it later means
 * vetting an account by its handle alone.
 *
 * PUBLIC — see PUBLIC_PATHS in src/proxy.ts. Nothing on it reads the database
 * except the uniqueness checks inside the action.
 */
export default async function CreatorApplyPage(
  props: PageProps<"/creator/apply">,
) {
  const { error } = await props.searchParams;
  const message = typeof error === "string" ? (MESSAGES[error] ?? null) : null;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-12">
      <Link
        href="/creator/start"
        aria-label="Back to how Nspiire works"
        className="inline-block"
      >
        <LogoMark size={34} />
      </Link>

      <h1 className="mt-8 text-3xl font-semibold tracking-tight sm:text-4xl">
        Put yourself forward
      </h1>
      <p className="mt-3 text-base leading-snug text-neutral-500">
        We read every one of these by hand, and we only take on creators we
        think we can actually get paid work. Tell us where to find you.
      </p>

      {message && (
        <p className="mt-6 rounded-lg border border-red-300 bg-red-50 px-5 py-4 text-base text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {message}
        </p>
      )}

      <form action={creatorApply} className="mt-8 flex flex-col gap-4">
        <FormGate retry={typeof error === "string"} />

        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Your name</span>
          <input name="name" required autoFocus className={field} />
        </label>

        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            className={field}
          />
        </label>

        {/* Platform and handle together: the handle means nothing without
            knowing where to type it, and on a phone two stacked fields for
            one answer is a scroll. */}
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-base font-medium">Where</span>
            <select name="platform" defaultValue="TIKTOK" className={field}>
              {PLATFORMS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-base font-medium">Handle</span>
            <input
              name="handle"
              required
              placeholder="@yourname"
              className={field}
            />
          </label>
        </div>

        {/* Required, because this number decides what Nspiire costs them —
            and saying so under the field is the difference between a price
            they chose and a price that appeared. It does NOT decide whether
            they can apply: nobody is turned away at this form for being
            small. */}
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Followers there</span>
          <input
            name="followerCount"
            inputMode="numeric"
            placeholder="48000"
            required
            className={field}
          />
          <span className="text-sm text-neutral-500">
            Roughly is fine — we check it once you&apos;re in. With{" "}
            {HOUSE_LINE} your account is Pro, and free.
          </span>
        </label>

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
          <span className="text-sm text-neutral-500">At least 12 characters.</span>
        </label>

        <button type="submit" className={arch("primary", "md", "mt-2 w-full")}>
          Apply
        </button>
      </form>

      {/* The memberships, said once, at the bottom, after the ask. Anyone
          can join free; what the audience decides is how much of each call
          you read, not whether you get in. */}
      <p className="mt-8 text-sm text-neutral-500">
        Joining is free and lets you browse the public campaign calls. Paid,{" "}
        {membershipPrice()} a month, opens the full brief on every call. With{" "}
        {HOUSE_LINE} you&apos;re Pro — everything, free. Nothing is ever
        charged without you choosing it.
      </p>
      <p className="mt-3 text-sm text-neutral-500">
        Already have an account?{" "}
        <Link href="/creator/login" className="underline underline-offset-4">
          Sign in
        </Link>
        .
      </p>
    </main>
  );
}
