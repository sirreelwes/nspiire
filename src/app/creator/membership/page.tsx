import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { IrisGreeting } from "@/components/Iris";
import { arch } from "@/components/Button";
import { requireCreatorForPaywall } from "@/lib/auth/creator";
import {
  BILLING_OPEN,
  HOUSE_LINE,
  bestAccount,
  freeByUncheckedReach,
  membershipPrice,
  platformLabel,
} from "@/lib/creators/standing";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Your membership",
};

/* A tint of the mark's accent, for grounds and hairlines. Written as
   color-mix against transparent rather than as a flat hex so one value works
   on white and on #0a0a0a — a baked cream ground goes muddy in dark mode,
   which is how this page previously ended up with flat 1px accent boxes that
   read as form validation. */
function accent(percent: number): string {
  return `color-mix(in srgb, var(--logo-accent) ${percent}%, transparent)`;
}

/**
 * The small tracked label that opens a block.
 *
 * The landing page's own device — a hairline in the accent with six words of
 * caps beside it — doing the work that `font-display text-xl` headings used
 * to do inside each box. It gives a section a top edge without a border, so
 * the page reads as laid out rather than as a stack of panels.
 */
function Eyebrow({
  children,
  tone = "accent",
}: {
  children: React.ReactNode;
  tone?: "accent" | "quiet";
}) {
  return (
    <p
      className={`flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] ${
        tone === "accent"
          ? "text-[var(--logo-accent)]"
          : "text-neutral-500 dark:text-neutral-400"
      }`}
    >
      <span
        aria-hidden="true"
        className="h-px w-6 shrink-0"
        style={{
          background:
            tone === "accent" ? "var(--logo-accent)" : accent(45),
        }}
      />
      {children}
    </p>
  );
}

/**
 * One of the two memberships, as a row on the plate.
 *
 * The page has always described both — free with the audience, paid under it
 * — inside running prose, which made the one the creator is actually on
 * something they had to work out from a paragraph. Set as a pair of rows with
 * theirs marked, the comparison is the first thing the eye does, and nothing
 * about the arrangement sells the paid one: the free row is first, and its
 * price is the larger word on the plate.
 */
function Tier({
  label,
  condition,
  price,
  unit,
  note,
  yours,
}: {
  label: string;
  condition: string;
  price: string;
  /** "a month", set small beside the figure. See the note on weight below. */
  unit?: string;
  note?: string;
  yours: boolean;
}) {
  return (
    <li
      className="relative flex items-baseline justify-between gap-5 border-t px-5 py-5 first:border-t-0 sm:px-6"
      style={{
        borderColor: accent(20),
        ...(yours ? { background: accent(5) } : null),
      }}
    >
      {/* The marker is a bar on the edge, not a border on the row: a ring
          around one of two rows makes the other look disabled. */}
      {yours && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-[3px]"
          style={{ background: "var(--logo-accent)" }}
        />
      )}

      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
          {label}
          {/* A chip rather than "· yours": on a phone the label wraps, and a
              mid-sentence separator stranded at the start of the second line
              reads as a typo. A chip that wraps looks placed. */}
          {yours && (
            <span
              className="rounded-full px-2 py-0.5 text-[0.625rem] leading-none text-[var(--logo-accent)]"
              style={{ background: accent(14) }}
            >
              Yours
            </span>
          )}
        </p>
        <p className="mt-1.5 text-base leading-snug text-neutral-700 dark:text-neutral-200">
          {condition}
        </p>
        {note && (
          <p className="mt-1 text-sm leading-snug text-neutral-500">{note}</p>
        )}
      </div>

      {/* The figure takes the display size and the unit does not. Set whole,
          "$9.99 a month" outweighed "Free" on the row above it, which is an
          emphasis nobody chose and the wrong one on a page whose first claim
          is that most creators pay nothing. */}
      <p className="shrink-0 whitespace-nowrap">
        <span className="font-display text-2xl font-medium tabular-nums tracking-tight sm:text-3xl">
          {price}
        </span>
        {unit && (
          <span className="ml-1.5 text-sm text-neutral-500">{unit}</span>
        )}
      </p>
    </li>
  );
}

/** A block of copy on a tinted ground, with its own tracked label. */
function Plate({
  label,
  title,
  children,
  tone = "accent",
}: {
  label: string;
  title: string;
  children: React.ReactNode;
  tone?: "accent" | "quiet";
}) {
  return (
    <section
      className="mt-10 rounded-3xl border px-6 py-7 sm:px-7"
      style={{
        borderColor: tone === "accent" ? accent(28) : accent(16),
        background: tone === "accent" ? accent(5) : "transparent",
      }}
    >
      <Eyebrow tone={tone}>{label}</Eyebrow>
      <h2 className="mt-4 font-display text-2xl font-medium leading-tight tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Where a creator is told what Nspiire costs them, and why.
 *
 * The second page under /creator that does not go through requireCreator():
 * requireCreator() is what sends an unpaid creator here, so calling it would
 * loop. requireCreatorForPaywall() is the same session and membership check
 * without the access one — see lib/auth/creator.ts.
 *
 * Three things this page has to be straight about, because they are the three
 * a creator could otherwise feel tricked by:
 *
 *   1. Audience makes it free, and growing into that is permanent. Nobody who
 *      clears the line is ever charged, and nothing cancels a subscription on
 *      their behalf if they grow — that is theirs to do, and it is said here.
 *   2. Paying does NOT buy work. Membership is the door; each campaign sets
 *      the audience it wants, and a subscription cannot talk a brand into
 *      taking somebody it asked not to see. A paywall that implied otherwise
 *      would be selling access to deals that aren't on offer.
 *   3. Right now there is nothing to pay. BILLING_OPEN is false, there is no
 *      checkout, and every creator under the line is in for free until there
 *      is — so this page says so rather than showing a dead button.
 *
 * And one thing it has to be straight about since the line started reading
 * synced figures only: a creator whose own numbers clear it is told that the
 * check is what is missing, not that they are too small. The alternative is a
 * page quoting 80,000 followers back at somebody while charging them for
 * being under 2,500, which is the single most insulting state this product
 * could put a creator in.
 *
 * ---
 *
 * On the look, which is the rest of the job: this is the one page in the
 * signed-in product a creator reads while deciding whether to trust it with
 * money, and it used to be set like a terms page — four bordered boxes, one
 * price buried mid-sentence, the two memberships described in prose. The
 * words were right, so they are unchanged. What moved is the typography.
 *
 * It borrows the front page's three devices rather than inventing a fourth:
 * the wordmark's own display face at a size meant to be looked at, the
 * accent as a hairline instead of as a box outline, and small tracked caps
 * where a heading would otherwise shout. The price is the biggest thing on
 * the screen because it is the fact the page exists to deliver — a number a
 * creator has to hunt for in a paragraph reads as a number somebody hoped
 * they would miss.
 */
export default async function CreatorMembershipPage() {
  const creator = await requireCreatorForPaywall();
  const firstName = creator.name.split(" ")[0];
  const standing = creator.standing;
  const best = bestAccount(creator.audience);
  // Nothing from a platform on file. The line credits a synced figure only,
  // so this is what stands between them and the answer either way.
  const nothingSynced = creator.audience.every((a) => !a.synced);
  const wouldBeFree = freeByUncheckedReach(creator.audience);
  const free = standing === "FREE_BY_REACH";

  return (
    <main className="relative isolate mx-auto w-full max-w-xl flex-1 px-5 py-14">
      {/* The atmosphere the front page gets from its tile wall, at the weight
          a reading surface can carry: one soft bloom of the accent behind the
          price and nothing else. Decorative, so it is hidden from the tree
          and cannot take a pointer. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem]"
        style={{
          background: `radial-gradient(60% 50% at 50% 12%, ${accent(9)}, transparent 70%)`,
        }}
      />

      <Link href="/" aria-label="Nspiire home page" className="inline-block">
        <LogoMark size={34} />
      </Link>

      <div className="mt-10">
        <IrisGreeting>
          {standing === "FREE_BY_REACH" ? (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Nspiire is free for you.
              </span>
            </p>
          ) : standing === "PAID" ? (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Your membership is paid up.
              </span>
            </p>
          ) : (
            <p>
              Hi {firstName}.{" "}
              <span className="text-neutral-500">
                Here&apos;s where your membership stands.
              </span>
            </p>
          )}
        </IrisGreeting>
      </div>

      <div className="mt-12">
        <Eyebrow>Your membership</Eyebrow>
      </div>

      {/* The same sentence either way, set as a lockup rather than as a line
          of text. Under the line the price takes the display size and the
          condition follows it quietly — the words in the order they were
          always in, with the one a creator came for made findable. */}
      {free ? (
        <h1 className="mt-5 font-display text-5xl font-medium leading-[0.95] tracking-tight sm:text-6xl">
          Your audience covers it.
        </h1>
      ) : (
        <h1 className="mt-5 font-display font-medium leading-[0.95] tracking-tight">
          <span className="block text-6xl tabular-nums sm:text-7xl">
            {membershipPrice()}
          </span>
          <span className="mt-3 block text-2xl leading-tight text-neutral-500 sm:text-3xl dark:text-neutral-400">
            a month, under {HOUSE_LINE}.
          </span>
        </h1>
      )}

      {/* Both memberships, on one plate, with theirs marked. The free row is
          first and reads "Free" at display size, which is the honest ordering
          on a page where most of the roster pays nothing. */}
      <ul
        className="mt-9 overflow-hidden rounded-3xl border"
        style={{ borderColor: accent(20) }}
      >
        <Tier
          label="With the audience"
          condition={HOUSE_LINE}
          price="Free"
          yours={free}
        />
        <Tier
          label="Under the line"
          condition="Anything below that"
          price={membershipPrice()}
          unit="a month"
          note={BILLING_OPEN ? undefined : "Not open yet — nothing to pay"}
          yours={!free}
        />
      </ul>

      {free ? (
        <>
          <p className="mt-9 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
            Nspiire is free with {HOUSE_LINE}
            {best?.followerCount != null && (
              <>
                , and you have{" "}
                {best.followerCount.toLocaleString("en-US")} on{" "}
                {platformLabel(best.platform)}
              </>
            )}
            . There is nothing to pay and nothing to set up.
          </p>
          <p className="mt-4 text-lg leading-snug text-neutral-500">
            It stays that way while your numbers do. If an account ever drops
            under the line I&apos;ll tell you here before anything changes —
            you will not find out from a charge.
          </p>
        </>
      ) : (
        <>
          <p className="mt-9 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
            Membership is free for creators with {HOUSE_LINE}. Your accounts
            are under that, so Nspiire is {membershipPrice()} a month — and the
            moment one of them clears the line it goes back to free and stays
            free.
          </p>

          {/* Their accounts as a ledger rather than a bulleted list: platform
              in tracked caps on the left, the figure set in the display face
              and right-aligned on the right, so two accounts can be compared
              against the line by scanning one column. */}
          {creator.audience.length > 0 && (
            <>
              <div className="mt-10">
                <Eyebrow tone="quiet">Your accounts</Eyebrow>
              </div>
              <ul className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {creator.audience.map((a) => (
                  <li
                    key={`${a.platform}-${a.followerCount ?? "none"}`}
                    className="flex items-baseline justify-between gap-5 py-4"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-500 dark:text-neutral-400">
                        {platformLabel(a.platform)}
                      </p>
                      {/* Said on the row itself. A creator reading a figure
                          that clears the line, on a page charging them for
                          being under it, is owed the reason in the same
                          breath. */}
                      {!a.synced && a.followerCount != null && (
                        <p className="mt-1 text-sm leading-snug text-amber-700 dark:text-amber-500">
                          your figure, not checked yet
                        </p>
                      )}
                    </div>
                    {a.followerCount == null ? (
                      <p className="shrink-0 text-base text-neutral-500">
                        no number on file
                      </p>
                    ) : (
                      <p className="shrink-0 whitespace-nowrap">
                        <span className="font-display text-2xl font-medium tabular-nums tracking-tight">
                          {a.followerCount.toLocaleString("en-US")}
                        </span>
                        <span className="ml-2 text-sm text-neutral-500">
                          followers
                        </span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}

          {nothingSynced && (
            <Plate
              label="One connection"
              title={
                wouldBeFree
                  ? "Your numbers may already cover this."
                  : "Let me read your numbers."
              }
            >
              <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
                {wouldBeFree
                  ? `What you told us at signup is over ${HOUSE_LINE} — and a figure typed into a form is not one I can hold a brand to, so the line does not count it yet. Connect TikTok and I read your follower count and your last posts from the platform itself. If it clears, membership is free from that moment and stays free.`
                  : `The line is read off the platform rather than off the signup form. Connect TikTok and I take your follower count and your recent posts from TikTok itself, so what you have counts for what it is — and if it clears ${HOUSE_LINE}, this goes free.`}
              </p>
              <p className="mt-3 text-base leading-relaxed text-neutral-500">
                It is the same figure every call reads, which is what stops
                anyone answering one with a number they typed — including over
                you.
              </p>
              <a
                href="/api/tiktok/connect"
                className={arch("primary", "md", "mt-6")}
              >
                Connect TikTok
              </a>
            </Plate>
          )}

          {/* The honest limit, before the price and not after it. A creator
              should not pay and then discover what paying is not. Set quiet
              — hairline, no ground — because a caveat on a tinted panel reads
              as a disclaimer somebody was made to print. */}
          <Plate
            label="What it does"
            title="What it does and doesn’t get you"
            tone="quiet"
          >
            <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
              It keeps your account, your rates and every open call in front of
              you. What it cannot do is talk a brand into taking you: each
              campaign names the audience it is looking for, and if yours is
              under that one, raising your hand there stays closed whether you
              pay or not.
            </p>
            <p className="mt-3 text-base leading-relaxed text-neutral-500">
              So if your numbers are a long way under, the honest answer is to
              grow first and come back. I would rather say that than take{" "}
              {membershipPrice()} off you every month for a feed you can only
              read.
            </p>
          </Plate>

          {BILLING_OPEN ? (
            /* There is no checkout yet, so this branch is unreachable and
               deliberately empty of a button: whoever wires Stripe puts the
               real one here, and until they do an unpayable button is worse
               than none. See BILLING_OPEN in lib/creators/standing.ts. */
            <p className="mt-10 text-lg leading-snug text-neutral-600 dark:text-neutral-300">
              Write to wes@vermardesign.com and we&apos;ll set your membership
              up by hand.
            </p>
          ) : (
            <Plate label="Today" title="Nothing to pay today.">
              <p className="mt-3 text-base leading-relaxed text-neutral-600 dark:text-neutral-300">
                We haven&apos;t opened subscriptions yet, so you are in with
                everything working and nothing owed. When that changes
                you&apos;ll hear it from us first, at {creator.email}, and
                you&apos;ll decide then.
              </p>
            </Plate>
          )}
        </>
      )}

      {/* The accent hairline closes the page the way it closes the front one,
          with the doors under it. */}
      <div className="mt-14">
        <div className="rule-accent" />
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/creator" className={arch("primary", "md")}>
            Back to my account
          </Link>
          <Link href="/creator/calls" className={arch("secondary", "md")}>
            Open calls
          </Link>
        </div>
      </div>
    </main>
  );
}
