import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { arch } from "@/components/Button";
import { signOut } from "@/app/login/actions";

/**
 * The console's navigation bar.
 *
 * Every gated page previously carried its own "← Dashboard" text crumb, which
 * meant three things: no way to reach Creators from Deals without going via the
 * dashboard, no visible home affordance on the dashboard itself (only the logo
 * mark, which nobody reads as a button), and no way to sign out at all —
 * signOut() existed and was wired to nothing.
 *
 * `current` renders that entry in the accent, which is the one place the
 * oxblood earns its keep here: it marks where you are rather than what to click.
 *
 * Centred, in three rows: the mark, the tabs, then sign out. It used to run
 * along the left with sign out pushed to the right by `ml-auto`, which at six
 * tabs wrapped into a row of tabs and a second row holding one right-aligned
 * link — a corner of the page that looked like a mistake. Stacking it gives
 * the mark the top of the page instead of the left edge of a nav, and holds
 * its shape at every width rather than only above the wrap point.
 */

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/creators", label: "Creators" },
  { href: "/deals", label: "Deals" },
  { href: "/brands", label: "Brands" },
  { href: "/calls", label: "Calls" },
  { href: "/outreach", label: "Outreach" },
] as const;

export function ConsoleNav({ current }: { current?: string }) {
  return (
    <header className="mb-10 flex flex-col items-center gap-3">
      <Link href="/" aria-label="Nspiire home page" className="shrink-0">
        <LogoMark size={34} />
      </Link>

      <nav aria-label="Console" className="flex flex-wrap justify-center gap-3">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={current === l.href ? "page" : undefined}
            className={arch(current === l.href ? "primary" : "secondary", "md")}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <form action={signOut}>
        <button
          type="submit"
          className="text-base text-neutral-500 underline underline-offset-4"
        >
          Sign out
        </button>
      </form>
    </header>
  );
}
