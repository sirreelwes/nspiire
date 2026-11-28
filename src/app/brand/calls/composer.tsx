"use client";

import type { BrandWash } from "@/lib/calls/poster";

import { useState } from "react";
import { Poster } from "@/components/CallPoster";
import { ConsoleSubmit } from "@/components/Console";
import { FIELD_AREA } from "@/components/console-ui";
import { posterSeed } from "@/lib/calls/poster";
import { payParts, payPartsForPlatforms } from "@/lib/calls/match";
import { normalizeBand, parsePayByPlatform } from "@/lib/calls/band";
import { MAX_LOOKBOOK_URL } from "@/lib/calls/lookbook";
import { toCents } from "@/lib/deals/terms";
import {
  HOUSE_LINE,
  effectiveRequirements,
} from "@/lib/creators/standing";
import { publishCall, updateCall } from "./actions";

/**
 * Writing a call, and rewriting one.
 *
 * Two required fields, and the poster above them redraws as the brand types —
 * which is the whole reason this is a client component. A brand writing a
 * casting call is making something creators will scroll past or stop on, and
 * a form that hides the result until submit gives them no way to tell which
 * they wrote. The wash is seeded on company plus headline, so what they see
 * here is exactly what gets posted.
 *
 * Everything below the headline is optional. The last version of this idea in
 * the product was a nine-field brief, and the lesson was that brands fill in
 * four fields and abandon the rest.
 *
 * The same form edits a call that is already out, because a campaign is not
 * written once. What changes in that mode is only what the fields START as and
 * which action the submit runs — a separate edit screen would be the same nine
 * inputs maintained twice, and the live poster matters more on an edit than on
 * a first draft: changing the headline changes the wash, and the brand should
 * watch that happen rather than discover it.
 */

const FORMATS = [
  "Dedicated video",
  "Integration",
  "Story set",
  "Photo set",
  "Sound placement",
  "Event appearance",
  "Whatever works",
] as const;

const field = `w-full ${FIELD_AREA}`;

const label =
  "text-xs font-medium uppercase tracking-[0.18em] text-[var(--ink-faint)]";

/** What the call already says, when this form is editing one. */
export type ExistingCall = {
  id: string;
  title: string;
  vibe: string | null;
  looking: string;
  format: string | null;
  deliverables: string | null;
  lookbookUrl: string | null;
  payMinCents: number | null;
  payMaxCents: number | null;
  /** Call.payByPlatform, as stored. Read through parsePayByPlatform(). */
  payByPlatform: unknown;
  budgetCents: number | null;
  postingWindow: string | null;
  spots: number | null;
  /** Call.requirements, as stored. Read through effectiveRequirements(). */
  requirements: unknown;
  /** Call.visibility — "PUBLIC" or "QUALIFIED". */
  visibility: string;
  /** Live calls get a word about what editing the band does to who sees it. */
  status: string;
};

/**
 * Cents back into something that belongs in a text box: "400", "125.50".
 * No symbol and no separators — it has to read back through toCents()
 * unchanged if the brand leaves the field alone.
 */
function money(cents: number | null): string {
  if (cents == null || cents <= 0) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function CallComposer({
  brandAccountId,
  companyName,
  logoSvg,
  brand,
  music,
  briefs,
  existing,
}: {
  brandAccountId: string;
  companyName: string;
  /** Their wordmark, so the preview shows the poster creators will see. */
  logoSvg?: string | null;
  /** The brand's own colours, so the preview is the poster they will get. */
  brand?: BrandWash | null;
  music: boolean;
  briefs: { id: string; artistName: string; mood: string | null }[];
  existing?: ExistingCall;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [vibe, setVibe] = useState(existing?.vibe ?? "");
  const [format, setFormat] = useState<string>(
    existing?.format ?? (music ? "Sound placement" : "Dedicated video"),
  );
  // The band is state purely so the poster can redraw as it is typed. The
  // preview's one job is "this is what a creator sees", and pay is now the
  // loudest thing on it — a brand should watch their own number land there.
  const [payMin, setPayMin] = useState(money(existing?.payMinCents ?? null));
  const [payMax, setPayMax] = useState(money(existing?.payMaxCents ?? null));

  // What each platform is worth to this brand, where the two are worth
  // different money. State, like the band, so the hint under them can show
  // what a creator on both would be paid before anybody publishes.
  const priced = parsePayByPlatform(existing?.payByPlatform);
  const [rateTikTok, setRateTikTok] = useState(
    money(priced.TIKTOK?.minCents ?? null),
  );
  const [rateInstagram, setRateInstagram] = useState(
    money(priced.INSTAGRAM?.minCents ?? null),
  );

  // What the call asks of a creator before they can put themselves forward.
  // A new call starts on the house line and an existing one on its own
  // numbers — effectiveRequirements() returns the house line for a call that
  // never set any, which is exactly what those calls are asking for.
  const asked = effectiveRequirements(existing?.requirements);
  const askedFollowers = asked.minFollowers;

  const headline = title.trim();
  // Read through the same formatter the live card uses, so the preview cannot
  // drift from it: both ends blank simply means no pay on the poster.
  const pay = payParts({
    payMinCents: toCents(payMin),
    payMaxCents: toCents(payMax),
    payRange: null,
  });
  // The pair, added up, exactly as the creator will be shown it. Only when
  // both are typed: one rate is not a roll-up, and a half-filled form should
  // not print a total that is really just one number.
  const tikTokCents = toCents(rateTikTok);
  const instagramCents = toCents(rateInstagram);
  const pair =
    tikTokCents != null && instagramCents != null
      ? payPartsForPlatforms(
          { payMinCents: null, payMaxCents: null, payRange: null },
          {
            TIKTOK: normalizeBand(tikTokCents, null) ?? undefined,
            INSTAGRAM: normalizeBand(instagramCents, null) ?? undefined,
          },
          ["TIKTOK", "INSTAGRAM"],
        )
      : null;

  const editing = existing != null;

  return (
    <form action={editing ? updateCall : publishCall} className="mt-8">
      {editing && <input type="hidden" name="callId" value={existing.id} />}

      {/* The poster, live. Deliberately the first thing on the page: the
          headline is the only field that is hard to write, and seeing it set
          large is what tells a brand whether they have written one. */}
      <div className="overflow-hidden rounded-[1.75rem] border border-[var(--line)]">
        <Poster
          seed={posterSeed({ brandAccountId, title: headline })}
          company={companyName}
          logoSvg={logoSvg}
          brand={brand}
          headline={headline || "Your campaign name goes here"}
          format={format}
          pay={pay}
        />
      </div>

      <div className="mt-10 flex flex-col gap-7">
        <label className="flex flex-col gap-2">
          <span className={label}>What you&apos;re calling it</span>
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            // A name, not a sentence. The old field asked "what are you
            // making" and showed a sentence as the example, so it got
            // sentences -- and a sentence set at poster size is a paragraph.
            maxLength={70}
            required
            placeholder="New Release Snow Edit"
            className={`${field} font-display text-xl sm:text-2xl`}
          />
          <span className="text-sm text-[var(--ink-soft)]">
            The name of the campaign, the way you would say it internally —
            this is the biggest thing on the poster.
          </span>
        </label>

        <label className="flex flex-col gap-2">
          <span className={label}>Three words for the feeling</span>
          <input
            name="vibe"
            value={vibe}
            onChange={(e) => setVibe(e.target.value)}
            maxLength={80}
            placeholder="soft, sunlit, unhurried"
            className={field}
          />
          <span className="text-sm text-[var(--ink-soft)]">
            Optional, and small — it sits above the name as art direction, not
            instead of it.
          </span>
        </label>

        <label className="flex flex-col gap-2">
          <span className={label}>Who you&apos;re looking for</span>
          <textarea
            name="looking"
            rows={3}
            maxLength={600}
            required
            defaultValue={existing?.looking ?? ""}
            placeholder="Creators who actually use the stuff — skin-first, no filters, happy on camera without a script."
            className={`${field} leading-snug`}
          />
        </label>

        {music && briefs.length > 0 && (
          <label className="flex flex-col gap-2">
            <span className={label}>Which song</span>
            <select
              name="briefId"
              className={field}
              defaultValue={briefs[0].id}
            >
              {briefs.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.artistName}
                  {b.mood ? ` — ${b.mood}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid gap-7 sm:grid-cols-2">
          <label className="flex flex-col gap-2">
            <span className={label}>Format</span>
            <select
              name="format"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              className={field}
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-2">
            <span className={label}>How many creators</span>
            <input
              name="spots"
              inputMode="numeric"
              defaultValue={existing?.spots ?? ""}
              placeholder="3"
              className={field}
            />
          </label>

          {/* Two numbers rather than a sentence, and this is the one field
              on the form that changes who sees the call. A creator sets a
              floor they won't go under; a call is shown to them when the top
              of this band reaches it. Left blank, the call goes to everyone
              and pay is a conversation — which is what the free-text line
              this replaced always meant, except nothing could act on it. */}
          <fieldset className="flex flex-col gap-2 sm:col-span-2">
            <legend className={label}>What it pays, a post</legend>
            <div className="mt-2 flex items-center gap-3">
              <input
                name="payMin"
                inputMode="decimal"
                maxLength={12}
                value={payMin}
                onChange={(e) => setPayMin(e.target.value)}
                placeholder="$400"
                aria-label="Lowest you'd pay for one post"
                className={field}
              />
              <span className="text-base text-[var(--ink-faint)]" aria-hidden>
                to
              </span>
              <input
                name="payMax"
                inputMode="decimal"
                maxLength={12}
                value={payMax}
                onChange={(e) => setPayMax(e.target.value)}
                placeholder="$800"
                aria-label="Most you'd pay for one post"
                className={field}
              />
            </div>
            {/* Per platform, and flat. The band above stays the call-wide
                answer; these two are for the brand whose TikTok post and
                Instagram post are not worth the same money. A creator who
                clears both can answer on both, and then these add up into one
                price and one payout — see payForPlatforms() in
                lib/calls/band.ts, which adds rather than discounts: two
                platforms are two posts and two fees. */}
            <div className="mt-3 grid grid-cols-2 gap-3">
              <input
                name="rateTIKTOK"
                inputMode="decimal"
                maxLength={12}
                value={rateTikTok}
                onChange={(e) => setRateTikTok(e.target.value)}
                placeholder="TikTok $1,200"
                aria-label="What one TikTok post pays"
                className={field}
              />
              <input
                name="rateINSTAGRAM"
                inputMode="decimal"
                maxLength={12}
                value={rateInstagram}
                onChange={(e) => setRateInstagram(e.target.value)}
                placeholder="Instagram $800"
                aria-label="What one Instagram post pays"
                className={field}
              />
            </div>
            <span className="text-sm text-[var(--ink-soft)]">
              Optional, and only worth filling in if a post on one is worth
              more to you than a post on the other. Each one shows up as its
              own card in the feed, so a creator sees the platform they
              qualify on and what it pays.
              {pair && (
                <>
                  {" "}
                  Someone who clears both can take both: {pair.amount}{" "}
                  {pair.unit}.
                </>
              )}{" "}
              Blank falls back to the band above.
            </span>

            <span className="text-sm text-[var(--ink-soft)]">
              Per post. Creators each set a rate they won&apos;t go under, so
              this is what decides who the call reaches — leave it blank and
              every creator sees it, with the price left to the conversation.
              {existing?.status === "OPEN" && (
                <>
                  {" "}
                  This call is live: widening the band shows it to more people,
                  and narrowing it takes it off some feeds.
                </>
              )}
            </span>
          </fieldset>

          {/* Who may answer. These two numbers decide who can raise a hand
              (and, if the brand picks "qualified creators only" below, who
              sees the call at all), and
              they are pre-filled with Nspiire's own line so a brand that
              never touches this field still gets a vetted audience. Lower
              them to open the call up, raise them to narrow it.

              Read as EITHER/OR, never both: a creator with 40,000 on TikTok
              and no Instagram clears a call asking for both numbers. Saying
              so in the hint matters — a brand reading it as "and" would set
              these far too low. */}
          <fieldset className="flex flex-col gap-2 sm:col-span-2">
            <legend className={label}>Who can answer it</legend>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <input
                name="minTikTok"
                inputMode="numeric"
                maxLength={12}
                defaultValue={askedFollowers.TIKTOK ?? ""}
                placeholder="5000"
                aria-label="Minimum TikTok followers"
                className={field}
              />
              <input
                name="minInstagram"
                inputMode="numeric"
                maxLength={12}
                defaultValue={askedFollowers.INSTAGRAM ?? ""}
                placeholder="1000"
                aria-label="Minimum Instagram followers"
                className={field}
              />
            </div>
            {/* The third way in, and the one worth reading twice: follower
                counts stopped tracking reach. An account with 255 followers
                averaging 9,500 views a post delivers more than plenty of
                5,000-follower ones, and a followers-only bar never sees it.
                One box rather than one per platform — a brand that cares
                which platform has the two above. */}
            <div className="mt-1">
              <input
                name="minAvgViews"
                inputMode="numeric"
                maxLength={12}
                defaultValue={asked.minAvgViews ?? ""}
                placeholder="10000"
                aria-label="Minimum average views per post"
                className={field}
              />
            </div>
            <span className="text-sm text-[var(--ink-soft)]">
              Followers on TikTok, then Instagram, then average views a post.
              A creator needs <em>any one</em> of the three — someone with the
              TikTok audience and no Instagram qualifies, and so does a small
              account whose posts reliably land. Everyone sees the call either
              way; this is who can put themselves in front of you. All three
              blank falls back to Nspiire&apos;s own line, {HOUSE_LINE}.
            </span>
          </fieldset>

          {/* Who may SEE it. The brand's call, per campaign. Public is the
              default because a call more people see is a call more people
              answer; qualified-only keeps it off the public feed and away
              from anyone under the numbers above. */}
          <fieldset className="flex flex-col gap-2 sm:col-span-2">
            <legend className={label}>Who can see it</legend>
            <label className="mt-2 flex items-start gap-3 text-base">
              <input
                type="radio"
                name="visibility"
                value="PUBLIC"
                defaultChecked={existing?.visibility !== "QUALIFIED"}
                className="mt-1"
              />
              <span>
                Anyone on Nspiire
                <span className="block text-sm text-[var(--ink-soft)]">
                  Listed on the public campaign calls, including for people who
                  haven&apos;t joined yet. Only creators who meet the numbers
                  above can raise a hand.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-base">
              <input
                type="radio"
                name="visibility"
                value="QUALIFIED"
                defaultChecked={existing?.visibility === "QUALIFIED"}
                className="mt-1"
              />
              <span>
                Qualified creators only
                <span className="block text-sm text-[var(--ink-soft)]">
                  Only creators who meet the numbers above ever see it. It is
                  not on the public feed.
                </span>
              </span>
            </label>
          </fieldset>

          {/* The whole campaign, where the band above is one post. This is
              what the console measures the picks against, and it is the field
              that makes a cast something a brand can plan rather than
              accumulate. */}
          <label className="flex flex-col gap-2 sm:col-span-2">
            <span className={label}>What the campaign can spend</span>
            <input
              name="budget"
              inputMode="decimal"
              maxLength={14}
              defaultValue={money(existing?.budgetCents ?? null)}
              placeholder="$12,000"
              className={`${field} sm:max-w-xs`}
            />
            <span className="text-sm text-[var(--ink-soft)]">
              The whole campaign, not one post. Only you ever see this — it
              never appears on the call and no creator is shown it. It keeps a
              running total as you pick people.
            </span>
          </label>

          <label className="flex flex-col gap-2">
            <span className={label}>When it posts</span>
            <input
              name="postingWindow"
              maxLength={100}
              defaultValue={existing?.postingWindow ?? ""}
              placeholder="Mid-March, two weeks"
              className={field}
            />
          </label>
        </div>

        <label className="flex flex-col gap-2">
          <span className={label}>What you need from them</span>
          <textarea
            name="deliverables"
            rows={2}
            maxLength={600}
            defaultValue={existing?.deliverables ?? ""}
            placeholder="One 45-second video, one story set, product in frame."
            className={`${field} leading-snug`}
          />
        </label>

        {/* The pictures. For anything with a product in it this is the brief —
            a creator cannot shoot your winter edit from a sentence about
            winter. A link rather than an upload: the edit is already live on
            your own site, and the page it sits on is better than anything
            that could be dragged in here. */}
        <label className="flex flex-col gap-2">
          <span className={label}>Where they can see it</span>
          <input
            name="lookbookUrl"
            /* Deliberately not type="url". That makes the browser refuse
               anything without a scheme — including this field's own
               placeholder — and a brand pasting "peppermayo.com/winter" gets
               "Please enter a URL" for an address that is perfectly fine.
               normalizeLookbookUrl() adds the https and is the real check. */
            type="text"
            inputMode="url"
            maxLength={MAX_LOOKBOOK_URL}
            defaultValue={existing?.lookbookUrl ?? ""}
            placeholder="peppermayo.com/collections/winter"
            className={field}
          />
          <span className="text-sm text-[var(--ink-soft)]">
            The collection page, a lookbook, a Drive folder — wherever the
            photos of the actual pieces live. Creators see this before they put
            a hand up, and it is what their work gets reviewed against.
          </span>
        </label>

        {/* Only on a first draft. The window is set when the call goes out,
            and re-offering it on every edit would quietly restart the clock
            on a call creators are already looking at. Closing it early is a
            separate, deliberate button on the call itself. */}
        {!editing && (
          <label className="flex flex-col gap-2 sm:max-w-xs">
            <span className={label}>Open for</span>
            <select name="openFor" defaultValue="month" className={field}>
              <option value="week">A week</option>
              <option value="fortnight">Two weeks</option>
              <option value="month">A month</option>
              <option value="open">Until you close it</option>
            </select>
          </label>
        )}
      </div>

      <div className="mt-10">
        <ConsoleSubmit
          size="lg"
          pending={editing ? "Saving…" : "Putting it out…"}
        >
          {editing ? "Save the changes" : "Put out the call"}
        </ConsoleSubmit>
      </div>
    </form>
  );
}
