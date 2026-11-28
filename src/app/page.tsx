import Link from "next/link";
import { arch } from "@/components/Button";
import { Logo } from "@/components/Logo";
import { TileWall } from "@/components/TileWall";

/**
 * The front page: a wall of frames, and one sentence standing in front of it.
 *
 * Mostly wall on purpose. What this place is cannot be argued in a paragraph
 * — it can be shown, as a lot of people making a lot of things — so the
 * centre of the screen holds three things only: the mark, the line said to
 * the creator, and one arch.
 *
 * One arch, because a pair of them under the wordmark made the front page
 * read as a sign-in screen, which is the one thing it is not: almost nobody
 * arriving here has an account. A single call to action does not ask the
 * visitor to say who they are first. The brand door stays at the foot of the
 * page and set as text, where a brand will look for it.
 *
 * Built mobile-first: nearly every creator arrives on a phone, the wordmark
 * spans the screen, and the actions are full-width thumb targets.
 *
 * No manager door. Sound placement still exists at /music for the companies
 * already using it, but it is not one of the three things a stranger is asked
 * to choose between on the way in.
 */
export default function Home() {
  return (
    <>
      <TileWall />

      {/* One screen, and the mark sits in the middle of it. The rest is
          absolutely placed at the foot rather than stacked underneath,
          because anything in the normal flow below the wordmark pushes it
          off centre by half its own height. min-h-dvh so a phone's browser
          chrome does not eat the bottom row. */}
      <main className="relative mx-auto flex min-h-dvh w-full max-w-2xl items-center justify-center px-4 text-center">
        <div className="w-full">
          <h1 className="-mx-4">
            <Logo fluid />
          </h1>

          {/* Said to the creator, about them. "Connecting creators to
              campaigns" described the company; this describes what is
              waiting for the person reading it, which is the only thing
              that gets a stranger to tap. */}
          <p className="mt-7 text-xl leading-snug text-neutral-600 sm:text-2xl dark:text-neutral-300">
            Brands want to partner with you
          </p>

          {/* One arch, not two. The pair of big buttons that used to sit
              here was a choice of door — creator or brand — and a choice is
              what made the page read as a sign-in screen. A single call to
              action is the opposite: it does not ask the visitor who they
              are, it tells them what to do next. The brand door stays a
              text link at the foot, where a brand will look for it.

              It opens the campaign calls themselves at /campaigns — the most
              prominent first, each with what it pays and the audience it
              needs. Not the password box and not a page of steps: the demand
              is the pitch, and showing it is quicker than describing it.
              Tapping a call is where a visitor is asked to join. */}
          <Link
            href="/campaigns"
            className={arch("primary", "lg", "mt-8 w-full max-w-[16rem] sm:w-auto")}
          >
            Get Nspiired
          </Link>
        </div>

        {/* The foot of the first screen: what the product does, then the
            doors. Out of the flow so the wordmark above stays on the
            viewport's centre line. */}
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-4 pb-6">
          {/* A hairline in the accent — the only colour on the page besides
              the mark, and the thing that makes it read as finished rather
              than bare. */}
          <div
            className="h-px w-16"
            style={{ background: "var(--logo-accent)" }}
          />

          {/* The whole pitch in six words. What used to sit here was three
              sentences about what Nspiire does for a creator — true, and the
              wrong length for the foot of a page whose job is the wall above
              it. The product explains itself on the surfaces where it is
              actually working. */}
          {/* Capitalised in CSS, not in the markup: the sentence stays in
              its own case for anyone copying it or hearing it read out, and
              set in caps it needs the letter-spacing or it sets like a
              shout. */}
          <p className="mt-6 max-w-sm text-sm uppercase leading-relaxed tracking-[0.16em] text-neutral-500 sm:text-base">
            Nspiired content without the middleman
          </p>

          {/* The brand door, set as text and sized for a thumb by the
              padding rather than by a box — a 44px target that does not look
              like a button.

              Only one link, because the creator's way in is the arch above
              and a second link to the same page would only make the visitor
              choose between two spellings of the same door. A returning
              creator taps Get Nspiired and lands in their own feed.

              The operator console is deliberately not here. It used to be,
              which gave a one-person internal login equal billing with the
              product and told every visitor where the back door is; it lives
              at /login and is bookmarked, not advertised. */}
          <nav className="mt-2 flex items-center justify-center text-base">
            <Link
              href="/brand/apply"
              className="px-3 py-3 text-neutral-600 underline decoration-neutral-300 underline-offset-[6px] transition-colors hover:text-[var(--logo-accent)] hover:decoration-[var(--logo-accent)] dark:text-neutral-300 dark:decoration-neutral-600"
            >
              For brands
            </Link>
          </nav>
        </div>
      </main>

      {/* Out of the centre and at the foot of the page, where a visitor
          looking for it will scroll. It has to stay reachable without a
          session: TikTok's app review follows these two links. */}
      <footer className="relative mx-auto w-full max-w-2xl px-4 pb-10 text-center text-sm text-neutral-500">
        <Link href="/terms" className="underline underline-offset-4">
          Terms
        </Link>
        <span className="px-2">·</span>
        <Link href="/privacy" className="underline underline-offset-4">
          Privacy
        </Link>
        <p className="mt-3 text-xs text-neutral-400">VerMar Design LLC</p>
      </footer>
    </>
  );
}
