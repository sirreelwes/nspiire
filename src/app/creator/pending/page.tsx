import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { IrisGreeting } from "@/components/Iris";
import { arch } from "@/components/Button";
import { requireCreatorAnyMembership } from "@/lib/auth/creator";
import { creatorSignOut } from "../actions";

export const dynamic = "force-dynamic";

/**
 * Where an applicant waits, and where a declined one is told so.
 *
 * The one page under /creator that does NOT go through requireCreator():
 * requireCreator() is what sends people here, so calling it would loop. It
 * uses requireCreatorAnyMembership() instead, which is the same session check
 * without the membership one — see lib/auth/creator.ts.
 *
 * It shows nothing but the creator's own state. No deals, no brands, no
 * roster, nothing another creator could be read out of: an unapproved account
 * is a stranger with a password, and this page is the whole of what a
 * stranger gets.
 */
export default async function CreatorPendingPage() {
  const creator = await requireCreatorAnyMembership();

  // Already in. Someone who was approved while this tab sat open, or who typed
  // the URL — either way the dashboard is theirs, so don't make them wonder.
  if (creator.membership === "ACTIVE") {
    return (
      <main className="mx-auto w-full max-w-md flex-1 px-5 py-16">
        <LogoMark size={34} />
        <h1 className="mt-8 text-3xl font-semibold tracking-tight">
          You&apos;re in.
        </h1>
        <Link href="/creator" className={arch("primary", "md", "mt-8 w-full")}>
          Open my account
        </Link>
      </main>
    );
  }

  const declined = creator.membership !== "PENDING";
  const firstName = creator.name.split(" ")[0];

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-16">
      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <div className="mt-10">
        <IrisGreeting>
          {declined ? (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                We&apos;re not taking this one on.
              </span>
            </p>
          ) : (
            <p>
              Hi {firstName}, I&apos;m Iris.{" "}
              <span className="text-neutral-500">
                Your application is with us.
              </span>
            </p>
          )}
        </IrisGreeting>
      </div>

      {declined ? (
        <>
          {/* The operator's own words, when they left any. A decision with no
              reason attached is the thing people write angry emails about, so
              the note is shown verbatim rather than summarised into
              nothing. */}
          {creator.decisionNote ? (
            <p className="mt-8 rounded-xl border border-neutral-200 px-5 py-4 text-base leading-relaxed text-neutral-700 dark:border-neutral-800 dark:text-neutral-300">
              {creator.decisionNote}
            </p>
          ) : (
            <p className="mt-8 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              It isn&apos;t a judgement on your work. We take on creators we
              think we can get paid work right now, and that depends as much on
              which brands are asking as on anything you do.
            </p>
          )}
          <p className="mt-4 text-base leading-relaxed text-neutral-500">
            If something has changed — a new audience, a different kind of
            work — write to wes@vermardesign.com and we&apos;ll look again.
          </p>
        </>
      ) : (
        <>
          <p className="mt-8 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
            A person reads every application, so this takes a day or two rather
            than a minute. We&apos;ll email {creator.email} either way.
          </p>
          <p className="mt-4 text-base leading-relaxed text-neutral-500">
            Nothing to do in the meantime. When you&apos;re in, the first thing
            I&apos;ll ask is what you charge — worth having a number in mind.
          </p>
        </>
      )}

      <div className="mt-12 border-t border-neutral-200 pt-8 dark:border-neutral-800">
        <form action={creatorSignOut}>
          <button type="submit" className={arch("secondary", "md")}>
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
