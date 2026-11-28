import {
  HOUSE_LINE,
  TIER_LABELS,
  membershipPrice,
  type Tier,
} from "@/lib/creators/standing";

/**
 * The three memberships, said once, the same way everywhere they appear —
 * the public feed, the join prompt, the four steps and the membership page.
 * The rules themselves live in lib/creators/standing.ts; this is only the
 * sentence each one gets.
 */
export const TIERS: { tier: Tier; price: string; body: string }[] = [
  {
    tier: "FREE",
    price: "Free",
    body: "Browse every public campaign call — what it pays, the audience it needs and the headline of the brief.",
  },
  {
    tier: "PAID",
    price: `${membershipPrice()} a month`,
    body: "The full brief on every call: deliverables, lookbook, dates and spots — and a raised hand on any call your audience qualifies for.",
  },
  {
    tier: "PRO",
    price: "Free",
    body: `For creators with ${HOUSE_LINE}. Everything in Paid, plus the calls brands keep for qualified creators only.`,
  },
];

export function TierList({ current }: { current?: Tier | null }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {TIERS.map((t) => {
        const mine = current === t.tier;
        return (
          <li
            key={t.tier}
            className={`rounded-2xl border px-5 py-5 ${
              mine
                ? "border-[var(--logo-accent)]"
                : "border-neutral-200 dark:border-neutral-800"
            }`}
          >
            {/* Name over price, not name beside price. Side by side, "$9.99 a
                month" does not fit a third of the row at this type size and
                broke across two lines against the name — which set the three
                cards at three different rhythms and read as a mistake. The
                price is skipped where it only repeats the name: Free costing
                "Free" says nothing twice, while Pro costing "Free" is the
                whole point of Pro. */}
            <p className="font-display text-xl font-medium">
              {TIER_LABELS[t.tier]}
            </p>
            {t.price !== TIER_LABELS[t.tier] && (
              <p className="mt-0.5 text-sm text-neutral-500">{t.price}</p>
            )}
            {mine && (
              <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-[var(--logo-accent)]">
                You&apos;re on this
              </p>
            )}
            <p className="mt-2 text-base leading-snug text-neutral-600 dark:text-neutral-300">
              {t.body}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
