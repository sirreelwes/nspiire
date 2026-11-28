import { LogoMark } from "@/components/Logo";
import Link from "next/link";

/**
 * A company's own wordmark in the console header.
 *
 * The console belongs to the brand while they are in it, and a brand knows
 * its own mark before it reads a word. Setting the company name in type says
 * "an account called Peppermayo"; the mark says "Peppermayo". Ours stays to
 * its left, small — their house, our building.
 *
 * The SVG is not theirs. It is a document this app built out of geometry read
 * off their site (lib/brands/logo.ts), which is why it can go in with
 * dangerouslySetInnerHTML: the string was assembled here from parsed numbers
 * and path data, not copied from a page. Nothing with behaviour can reach
 * this, because nothing copies an attribute that is not on the allowlist.
 *
 * No mark stored, or none we could get, and the name is set in type instead —
 * which is also what a company with no matched Brand row gets.
 */
export function BrandMark({
  name,
  svg,
  height = 22,
}: {
  name: string;
  svg?: string | null;
  /** Cap height of the mark in px. Width follows the artwork. */
  height?: number;
}) {
  if (!svg) {
    return <span className="truncate font-display text-lg font-medium">{name}</span>;
  }
  return (
    <span
      role="img"
      aria-label={name}
      style={{ height }}
      className="block max-w-[min(14rem,45vw)] shrink text-[var(--ink)] [&>svg]:block [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/**
 * The console's header, which was the same twelve lines on every page.
 *
 * `right` is whatever that page puts opposite the lockup — signing out on the
 * landing page, a way back on the inside pages.
 */
export function ConsoleHeader({
  name,
  svg,
  markHref,
  right,
  className,
}: {
  name: string;
  svg?: string | null;
  /** Where their own mark goes. The inside pages send it back to /brand. */
  markHref?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  const mark = <BrandMark name={name} svg={svg} />;
  return (
    <header
      className={`flex items-center gap-x-4 border-b border-[var(--line)] pb-5${className ? ` ${className}` : ""}`}
    >
      <Link href="/" aria-label="Nspiire home page" className="shrink-0">
        <LogoMark size={30} />
      </Link>
      {markHref ? (
        <Link href={markHref} className="min-w-0 transition-opacity hover:opacity-70">
          {mark}
        </Link>
      ) : (
        mark
      )}
      {right ? <div className="ml-auto shrink-0">{right}</div> : null}
    </header>
  );
}
