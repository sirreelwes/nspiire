"use client";

import { useState } from "react";
import { Poster } from "@/components/CallPoster";
import { SubmitButton } from "@/components/SubmitButton";
import { posterSeed } from "@/lib/calls/poster";
import { publishCall } from "./actions";

/**
 * Writing a call.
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

export function CallComposer({
  brandAccountId,
  companyName,
  music,
  briefs,
}: {
  brandAccountId: string;
  companyName: string;
  music: boolean;
  briefs: { id: string; artistName: string; mood: string | null }[];
}) {
  const [title, setTitle] = useState("");
  const [vibe, setVibe] = useState("");
  const [format, setFormat] = useState<string>(
    music ? "Sound placement" : "Dedicated video",
  );

  const headline = title.trim();

  return (
    <form action={publishCall} className="mt-8">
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
              placeholder="3"
              className={field}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className={label}>What it pays</span>
            <input
              name="payRange"
              maxLength={100}
              placeholder="$400–800 a video"
              className={field}
            />
            <span className="text-sm text-neutral-500">
              In your words. Leave it blank and creators will ask.
            </span>
          </label>

          <label className="flex flex-col gap-2">
            <span className={label}>When it posts</span>
            <input
              name="postingWindow"
              maxLength={100}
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
            placeholder="One 45-second video, one story set, product in frame."
            className={`${field} leading-snug`}
          />
        </label>

        <label className="flex flex-col gap-2 sm:max-w-xs">
          <span className={label}>Open for</span>
          <select name="openFor" defaultValue="month" className={field}>
            <option value="week">A week</option>
            <option value="fortnight">Two weeks</option>
            <option value="month">A month</option>
            <option value="open">Until I close it</option>
          </select>
        </label>
      </div>

      <div className="mt-10">
        <SubmitButton size="lg" pending="Putting it out…">
          Put out the call
        </SubmitButton>
      </div>
    </form>
  );
}
