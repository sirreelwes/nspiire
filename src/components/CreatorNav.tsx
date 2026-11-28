import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { creatorSignOut } from "@/app/creator/actions";

/**
 * The header every signed-in creator surface carries.
 *
 * Four pages were each carrying their own, and they had drifted: the account
 * page offered "Your work" and a sign-out, the feed and the work list offered
 * "Your account" and no way out, a call offered only "Open calls". Worse, all
 * four hung the mark on "/", which is the marketing page — a signed-in
 * creator tapping the logo was put back on the pitch written for strangers.
 *
 * So one header, three parts, the same on every page:
 *
 *   left    the way back to /creator, which is the page that actually
 *           tracks them — what they are owed, what has been paid, and every
 *           campaign they have raised a hand for. On /creator itself that
 *           would point at the page you are standing on, so there it points
 *           on to the work.
 *   centre  the mark, and it goes to the campaigns. That is the one thing a
 *           creator comes back for, and a logo in the middle of a header is
 *           already read as the way home — so home is the feed, not the
 *           marketing page.
 *   right   sign out, which two of these pages did not offer at all.
 *
 * A grid rather than a flex row, because centred means centred against the
 * header, not against whatever the left-hand link happens to say. Equal 1fr
 * cheeks hold the mark on the page's midline whether the left says "Your
 * account" or "Your work · 2 waiting on you".
 *
 * The signed-in creator is sent to their own feed rather than /campaigns:
 * /campaigns redirects a member straight to /creator/calls anyway, and the
 * feed is the one that knows what their membership can see.
 */
export function CreatorNav({
  current,
  owed = 0,
}: {
  /** Which of the creator surfaces is being shown. */
  current?: "account" | "campaigns" | "work";
  /** Cuts that are waiting on them, shown beside the work link. */
  owed?: number;
}) {
  /* On the account page the left-hand link would be a link to here, so it
     carries on to the work instead — and takes the count with it. */
  const onAccount = current === "account";

  return (
    <header className="mb-10 grid grid-cols-[1fr_auto_1fr] items-center gap-x-3">
      <div className="justify-self-start">
        {onAccount ? (
          <Link
            href="/creator/work"
            aria-current={undefined}
            className="text-base underline underline-offset-4"
          >
            Your work
            {owed > 0 && (
              <span className="text-neutral-500"> · {owed} waiting on you</span>
            )}
          </Link>
        ) : (
          <Link
            href="/creator"
            className="text-base underline underline-offset-4"
          >
            Your account
          </Link>
        )}
      </div>

      <Link
        href="/creator/calls"
        aria-label="Nspiire campaigns"
        aria-current={current === "campaigns" ? "page" : undefined}
        className="shrink-0 justify-self-center"
      >
        <LogoMark size={34} />
      </Link>

      <form action={creatorSignOut} className="justify-self-end">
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
