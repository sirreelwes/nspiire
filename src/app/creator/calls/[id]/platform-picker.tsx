"use client";

import { useState } from "react";
import { payPartsForPlatforms } from "@/lib/calls/match";
import type { PayBand, PayByPlatform } from "@/lib/calls/band";
import type { Platform } from "@/lib/creators/onboarding";

export type PlatformOption = {
  platform: Platform;
  label: string;
  /** Null when they can answer on it; a short sentence when they cannot. */
  blocked: string | null;
};

/**
 * Which platforms this creator is answering on, and what that adds up to.
 *
 * A client component for exactly one reason: the price has to move as the
 * boxes are ticked. Somebody deciding whether to make two posts instead of
 * one is deciding on the total, and making them submit the form to find out
 * what the total is would be asking them to guess at their own fee.
 *
 * The arithmetic is payPartsForPlatforms(), the same function the feed cards
 * and the brand's own composer print — so the figure here cannot drift from
 * the one on the poster they tapped to get here.
 *
 * The boxes are plain form fields named `platforms` inside the page's own
 * form. Nothing is trusted from here: raiseHand() re-runs
 * qualifiedPlatforms() against the session's own audience, so a value that
 * was never on the page buys nothing by being posted.
 */
export function PlatformPicker({
  options,
  pay,
  callWide,
  payRange,
  preselected,
}: {
  options: PlatformOption[];
  pay: PayByPlatform;
  callWide: PayBand | null;
  payRange: string | null;
  preselected: Platform[];
}) {
  const [picked, setPicked] = useState<Platform[]>(preselected);

  const asCall = {
    payMinCents: callWide?.minCents ?? null,
    payMaxCents: callWide?.maxCents ?? null,
    payRange,
  };
  const total = payPartsForPlatforms(asCall, pay, picked);

  function toggle(platform: Platform) {
    setPicked((current) =>
      current.includes(platform)
        ? current.filter((p) => p !== platform)
        : [...current, platform],
    );
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm uppercase tracking-[0.14em] text-neutral-400">
        Where you&apos;d post it
      </legend>

      <ul className="flex flex-col gap-2">
        {options.map((option) => {
          const one = payPartsForPlatforms(asCall, pay, [option.platform]);
          const on = picked.includes(option.platform);
          return (
            <li key={option.platform}>
              <label
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                  option.blocked
                    ? "border-neutral-200 opacity-60 dark:border-neutral-800"
                    : on
                      ? "border-[var(--logo-accent)]"
                      : "cursor-pointer border-neutral-300 dark:border-neutral-700"
                }`}
              >
                <input
                  type="checkbox"
                  name="platforms"
                  value={option.platform}
                  checked={on}
                  disabled={option.blocked != null}
                  onChange={() => toggle(option.platform)}
                  className="h-4 w-4 accent-[var(--logo-accent)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-medium">
                    {option.label}
                  </span>
                  {option.blocked && (
                    <span className="block text-sm text-neutral-500">
                      {option.blocked}
                    </span>
                  )}
                </span>
                {one && (
                  <span className="shrink-0 text-base tabular-nums text-neutral-500">
                    {one.amount}
                  </span>
                )}
              </label>
            </li>
          );
        })}
      </ul>

      {/* The total, and what it is a total OF. A doubled figure with no
          explanation beside it is the one thing worse than no figure. */}
      {picked.length === 0 ? (
        <p className="text-base leading-snug text-neutral-500">
          Pick at least one. If you clear both you can take both, and the two
          fees come to you as one payment.
        </p>
      ) : (
        total && (
          <p className="text-base leading-snug text-neutral-600 dark:text-neutral-300">
            <span className="font-medium">
              {total.amount}
              {total.unit ? ` ${total.unit}` : ""}
            </span>
            {picked.length > 1 && (
              <>
                {" "}
                — {picked.length} posts, one payout. The brand pays it in
                before you make anything.
              </>
            )}
          </p>
        )
      )}
    </fieldset>
  );
}
