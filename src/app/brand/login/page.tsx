import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { ALERT, FIELD, SOLID } from "@/components/console-ui";
import { brandSignIn } from "../actions";

export const dynamic = "force-dynamic";

export default async function BrandLoginPage(
  props: PageProps<"/brand/login">,
) {
  const { error } = await props.searchParams;

  return (
    <main className="console flex flex-1 flex-col justify-center">
      <div className="mx-auto flex w-full max-w-sm flex-col px-5 py-16">
      <Link href="/" aria-label="Nspiire home page" className="self-start">
        <LogoMark size={34} />
      </Link>

      <h1 className="mt-8 font-display text-4xl font-medium leading-[1.05] tracking-tight">
        Brand sign in
      </h1>

      {error === "denied" && (
        <p className={`mt-6 ${ALERT}`}>
          That email and password don&apos;t match an account.
        </p>
      )}

      <form action={brandSignIn} className="mt-8 flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Email</span>
          <input name="email" type="email" autoComplete="username" required autoFocus className={FIELD} />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-base font-medium">Password</span>
          <input name="password" type="password" autoComplete="current-password" required className={FIELD} />
        </label>
        <button type="submit" className={`${SOLID} mt-2 w-full`}>
          Sign in
        </button>
      </form>

      <p className="mt-8 text-sm text-[var(--ink-soft)]">
        No account?{" "}
        <Link href="/brand/apply" className="underline underline-offset-4">
          Apply for the roster
        </Link>
        .
      </p>
      </div>
    </main>
  );
}
