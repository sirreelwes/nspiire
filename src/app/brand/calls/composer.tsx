"use client";

import { useState } from "react";
import { Poster } from "@/components/CallPoster";
import { SubmitButton } from "@/components/SubmitButton";
import { posterSeed } from "@/lib/calls/poster";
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

const field =
  "w-full rounded-xl border border-neutral-300 bg-transparent px-4 py-3 text-base outline-none transition-colors focus:border-neutral-500 dark:border-neutral-700 dark:focus:border-neutral-400";

const label = "text-sm uppercase tracking-[0.14em] text-neutral-400";

/** What the call already says, when this form is editing one. */
export type ExistingCall = {
  id: string;
  title: string;
  vibe: string | null;
  looking: string;
  format: string | null;
  deliverables: string | null;
  payMinCents: number | null;
  payMaxCents: number | null;
  budgetCents: number | null;
  postingWindow: string | null;
  spots: number | null;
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
  music,
  briefs,
  existing,
}: {
  brandAccountId: string;
  companyName: string;
  music: boolean;
  briefs: { id: string; artistName: string; mood: string | null }[];
  existing?: ExistingCall;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [vibe, setVibe] = useState(existing?.vibe ?? "");
  const [format, setFormat] = useState<string>(
    existing?.format ?? (music ? "Sound placement" : "Dedicated video"),
  );

  const headline = title.trim();
  const editing = existing != null;

  return (
    <form action={editing ? updateCall : publishCall} className="mt-8">
      {editing && <input type="hidden" name="callId" value={existing.id} />}

      {/* The poster, live. Deliberately the first thing on the page: the
          headline is the only field that is hard to write, and seeing it set
          large is what tells a brand whether they have written one. */}
      <div className="overflow-hidden rounded-[1.75rem] border border-neutral-200 dark:border-neutral-800">
        <Poster
          seed={posterSeed({ brandAccountId, title: headline })}
          company={companyName}
          vibe={vibe.trim() || headline || null}
          format={format}
        />
        <div className="px-6 py-6 sm:px-8">
          <p
            className={`font-display text-2xl font-medium leading-snug tracking-tight sm:text-3xl ${
              vibe.trim() && headline
                ? ""
                : "text-neutral-300 dark:text-neutral-700"
            }`}
          >
            {/* Mirrors CallCard: the vibe owns the poster, and the headline
                sits underneath only when there is a vibe above it. */}
            {vibe.trim()
              ? headline || "Your headline goes here"
              : "Your headline goes on the poster"}
          </p>
        </div>
      </div>

      <div className="mt-10 flex flex-col gap-7">
        <label className="flex flex-col gap-2">
          <span className={label}>What are you making</span>
          <input
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            required
            placeholder="Three faces for a spring skincare drop"
            className={`${field} font-display text-xl sm:text-2xl`}
          />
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
          <span className="text-sm text-neutral-500">
            This is the line on the poster. It is the only thing most creators
            will read before deciding to open it.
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
                defaultValue={money(existing?.payMinCents ?? null)}
                placeholder="$400"
                aria-label="Lowest you'd pay for one post"
                className={field}
              />
              <span className="text-base text-neutral-400" aria-hidden>
                to
              </span>
              <input
                name="payMax"
                inputMode="decimal"
                maxLength={12}
                defaultValue={money(existing?.payMaxCents ?? null)}
                placeholder="$800"
                aria-label="Most you'd pay for one post"
                className={field}
              />
            </div>
            <span className="text-sm text-neutral-500">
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
            <span className="text-sm text-neutral-500">
              The whole campaign, not one post. Only you ever see this — it
              never appears on the call and no creator is shown it. I use it to
              keep a running total as you pick people.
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
              <option value="open">Until I close it</option>
            </select>
          </label>
        )}
      </div>

      <div className="mt-10">
        <SubmitButton
          size="lg"
          pending={editing ? "Saving…" : "Putting it out…"}
        >
          {editing ? "Save the changes" : "Put out the call"}
        </SubmitButton>
      </div>
    </form>
  );
}
