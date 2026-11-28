/**
 * The outreach list, and the one place the email is written.
 *
 * Why the draft lives in a function rather than 21 stored bodies: the pitch is
 * one argument with one variable in it. Stored bodies drift — somebody improves
 * the opening on Babyboo and the other twenty keep the old one. Here, changing
 * `compose` changes every email on the page, and the only thing a target
 * carries is the sentence that is true about that brand and no other.
 *
 * The rules `compose` follows are Pitch's, from src/lib/agents/pitch.ts, for
 * the same reasons they apply there: two short paragraphs then one clear ask,
 * exactly one concrete figure and never an invented one, a specific reason why
 * this brand, no "I hope this finds you well", no hype, no emoji, no
 * exclamation marks, nothing promised about results.
 *
 * NO EMAIL ADDRESSES ARE STORED HERE, and none should be added from a model.
 * Scout's rule — "a name and a category can be verified by a human in a
 * minute; an email address gets sent to a stranger" — is the same rule. Of the
 * brands below, two publish a route for creator partnerships and the rest were
 * checked and publish none, so the address is typed on the page by whoever
 * found it, next to where they found it.
 */

export type Owner = "Wes" | "Gabi";

export type Sender = {
  readonly name: string;
  /** How they introduce themselves. The only line that differs by sender. */
  readonly opener: string;
};

export const SENDERS: Record<Owner, Sender> = {
  Wes: { name: "Wes Bailey", opener: "I run Nspiire." },
  Gabi: { name: "Gabi", opener: "I work with Wes Bailey at Nspiire." },
};

export type Target = {
  readonly slug: string;
  readonly name: string;
  /** 1 Austin and in person · 2 Peppermayo's shape · 3 the next category over */
  readonly tier: 1 | 2 | 3;
  readonly owner: Owner;
  readonly site?: string;
  /** Sponsored influencer posts in the twelve months to October 2026. */
  readonly postsPerYear?: string;
  /** Share of their creator partnerships where the creator averages 10K+
   *  views a post — the number that separates a budget from a gifting list. */
  readonly paidTierPct?: number;
  /** The sentence that is true about this brand and no other. Goes into the
   *  email verbatim, so it carries the one concrete figure. */
  readonly reason: string;
  /** Why this one is next, short enough to lead a page with. Only needed by a
   *  brand with no tracked programme, which cannot be led with a figure. */
  readonly headline?: string;
  /**
   * A published address, and the page it was read from.
   *
   * The rule is not "no addresses" — it is no address without a source. An
   * address a person can re-read on the brand's own contact page is research,
   * which is what Scout's rule asks for; an address a model produced from the
   * shape of a domain is a guess aimed at a stranger's inbox. Every one of
   * these was read off the page named in `source` on 28 November 2026.
   *
   * `kind` is how much the door is worth. `partnerships` is the inbox that
   * exists for this conversation; `press` is adjacent and usually read by
   * someone who can forward it; `general` is customer service, where a pitch
   * competes with order enquiries and often loses.
   */
  readonly contact?: {
    readonly address: string;
    readonly source: string;
    readonly kind: "partnerships" | "press" | "general";
  };
  /** How to reach them when no address is published. */
  readonly routeIn?: string;
  readonly routeUrl?: string;
  /** Anything the sender should know before writing. Never sent. */
  readonly note?: string;
};

/** Where every figure on this page came from, so it can be re-read. */
export const SOURCE =
  "Modash brand breakdowns, twelve months to October 2026, read 28 November 2026";

export const SUBJECT = "Who you're looking for";

/**
 * The email, as it will be sent.
 *
 * Peppermayo is deliberately absent. It is the strongest line available and it
 * is somebody else's name — it goes in by hand, once they have agreed to it.
 */
export function compose(t: Target, owner: Owner = t.owner): string {
  const from = SENDERS[owner];
  return [
    `${from.opener} We represent social media creators and handle their deals end to end — we find the fit, agree the terms, write the contract and track the money, so your side of it is one conversation and one invoice.`,
    "",
    `I'm writing to you in particular because ${t.reason}. If you tell me who you're looking for, I'll tell you honestly whether I have them or whether I'd be recruiting.`,
    "",
    "Worth fifteen minutes?",
    "",
    from.name,
    "Nspiire",
  ].join("\n");
}

/** Checked, and they publish nothing. Not "not looked at". */
const UNCHECKED =
  "Their own site publishes no address — find whoever owns creator partnerships.";

export const TARGETS: readonly Target[] = [
  // ─── Tier 1 · Austin, and in the room ────────────────────────────────────
  {
    slug: "jetty",
    name: "Jetty",
    tier: 1,
    owner: "Wes",
    site: "https://drinkjetty.com",
    headline:
      "nineteen days old, no agency of record, and the founder still reads the mail",
    reason:
      "you launched on 9 November and are already on shelf in Whole Foods and selling on Target and Amazon, which is a lot of new shelf to explain to people at once",
    routeIn:
      'Their contact form has an "Influencer & Content Creator" inquiry type — use that, not a cold address.',
    routeUrl: "https://drinkjetty.com/pages/contact",
    note: "Allison and Stephen Ellsworth, who built poppi on TikTok creators. Austin, about 14 people, self-funded at $2.5M, launched 19 days ago. Founder runs marketing and there is no agency of record yet. This one is a meeting, not an email.",
  },
  {
    slug: "tecovas",
    name: "Tecovas",
    tier: 1,
    owner: "Wes",
    site: "https://www.tecovas.com",
    postsPerYear: "3.3k",
    paidTierPct: 51.7,
    reason:
      "roughly half of your creator partnerships over the last year were with people averaging more than 10,000 views a post, which is a brand paying for work rather than seeding product",
    routeIn:
      "No published address. Their affiliate programme runs through Impact — that is the wrong door, so go to whoever owns creator partnerships.",
    routeUrl: "https://www.tecovas.com/p/affiliate-program",
    note: "Austin, founder-led since 2015, 60+ stores, 82% US. Say plainly that this is not an affiliate pitch — they already have that, on Impact, and it is a different thing from a paid placement.",
  },

  // ─── Tier 2 · Peppermayo's exact shape ───────────────────────────────────
  {
    slug: "babyboo",
    name: "BABYBOO FASHION",
    tier: 2,
    owner: "Wes",
    postsPerYear: "4.1k",
    paidTierPct: 66.3,
    reason:
      "two thirds of your creator partnerships over the last year were with people averaging more than 10,000 views a post, on about 4,000 posts — that is a brand paying a few people properly rather than seeding a lot of them",
    contact: {
      address: "contactus@babyboofashion.com",
      source: "https://www.babyboofashion.com/",
      kind: "general",
    },
    note: "Highest paid-tier share in this tier and a sixth of Peppermayo's volume. The best email on the list. US 41%.",
  },
  {
    slug: "showpo",
    name: "Showpo",
    tier: 2,
    owner: "Wes",
    postsPerYear: "2.8k",
    paidTierPct: 58.4,
    reason:
      "58% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, on under 3,000 posts — fewer partners, paid properly",
    contact: {
      address: "info@showpo.com",
      source: "https://www.showpo.com/",
      kind: "general",
    },
    note: "Smallest volume in the tier, second-highest paid skew. Instagram-led at 66%. US 48.5%.",
  },
  {
    slug: "white-fox",
    name: "White Fox Boutique",
    tier: 2,
    owner: "Wes",
    postsPerYear: "20.6k",
    paidTierPct: 41.7,
    reason:
      "you are not short of reach — 20,000 sponsored posts last year says that — so I am not writing to you about reach",
    contact: {
      address: "collabs@whitefoxboutique.com",
      source: "https://whitefoxboutique.com/pages/contact-us",
      kind: "partnerships",
    },
    note: "Peppermayo's closest rival at scale and one of its two named overlaps. Leads the US at 51.3%. They have an in-house machine, so sell the priced, curated placement and nothing else.",
  },
  {
    slug: "minga-london",
    name: "Minga London",
    tier: 2,
    owner: "Gabi",
    paidTierPct: 56.3,
    reason:
      "56% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, which is a brand that pays rather than gifts",
    routeIn: UNCHECKED,
    note: "UK. Volume not captured — read their breakdown page before writing.",
  },
  {
    slug: "meshki",
    name: "MESHKI",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "5.7k",
    paidTierPct: 49.4,
    reason:
      "about half of your creator partnerships over the last year were with people averaging more than 10,000 views a post, which is a brand paying for work rather than seeding product",
    contact: {
      address: "hello@meshki.us",
      source: "https://www.meshki.us/",
      kind: "general",
    },
    note: "US only 36%, so more global than the rest of the tier — creator fit matters more here.",
  },
  {
    slug: "motel-rocks",
    name: "Motel Rocks",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "13.7k",
    paidTierPct: 34.7,
    reason:
      "99.9% of your creator work over the last year was on TikTok, which makes what I want to put to you a single, simple brief rather than a campaign",
    contact: {
      address: "press@motelrocks.com",
      source: "https://us.motelrocks.com/pages/press",
      kind: "press",
    },
    note: "The cleanest call to write on the list — one platform, one format.",
  },
  {
    slug: "oh-polly",
    name: "Oh Polly",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "7.2k",
    paidTierPct: 34.1,
    reason:
      "a third of your creator partnerships over the last year were with people averaging more than 10,000 views a post, so you already buy the tier I am talking about",
    routeIn: UNCHECKED,
    note: "US 36%.",
  },
  {
    slug: "beginning-boutique",
    name: "Beginning Boutique",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "4.2k",
    paidTierPct: 32.3,
    reason:
      "just over half your creator content last year came from US creators, on about 4,000 posts, which reads like a brand growing a market rather than holding one",
    contact: {
      address: "marketing@beginningboutique.com.au",
      source: "https://www.beginningboutique.com/pages/contact-us",
      kind: "partnerships",
    },
    note: "US 52.6%.",
  },
  {
    slug: "edikted",
    name: "Edikted",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "37.1k",
    paidTierPct: 29.2,
    reason:
      "13,400 different creators posted for you last year, which means the thing you are short of is not people — it is a placement you can price and predict",
    contact: {
      address: "hello@edikted.com",
      source: "https://edikted.com/pages/faq",
      kind: "general",
    },
    note: "Biggest programme on the list, 80.7% TikTok, US 63.3%. Lead with the priced placement; reach is not a problem they have.",
  },
  {
    slug: "hello-molly",
    name: "Hello Molly",
    tier: 2,
    owner: "Gabi",
    paidTierPct: 37.0,
    reason:
      "37% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, so you already pay for this tier",
    contact: {
      address: "pr@hellomolly.com",
      source: "https://www.hellomolly.com/pages/faq",
      kind: "press",
    },
    note: "AU. Volume not captured — read their breakdown page before writing.",
  },
  {
    slug: "dolls-kill",
    name: "Dolls Kill",
    tier: 2,
    owner: "Gabi",
    postsPerYear: "4.6k",
    paidTierPct: 21.1,
    reason:
      "a fifth of your creator partnerships over the last year were with people averaging more than 10,000 views a post, so most of what you run is seeding rather than paid",
    routeIn: UNCHECKED,
    note: "Gifting-heavy. Last in the tier — write to them when the ones above have answered.",
  },

  // ─── Tier 3 · Same buyer, next category over ─────────────────────────────
  {
    slug: "frankie-shop",
    name: "The Frankie Shop",
    tier: 3,
    owner: "Wes",
    postsPerYear: "2.0k",
    paidTierPct: 69.0,
    reason:
      "69% of your creator partnerships over the last year were with people averaging more than 10,000 views a post — the highest share of any brand I checked, on only 2,000 posts",
    contact: {
      address: "info@thefrankieshop.com",
      source: "https://thefrankieshop.com/pages/contact",
      kind: "general",
    },
    note: "Few partners, each paid properly, elevated brand. The closest thing on this list to what Nspiire actually sells. Worth a phone call if one of our creators fits them.",
  },
  {
    slug: "brooklinen",
    name: "Brooklinen",
    tier: 3,
    owner: "Gabi",
    paidTierPct: 62.5,
    reason:
      "62% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, which is a brand buying work rather than sending sheets out",
    contact: {
      address: "influencer@brooklinen.com",
      source: "https://www.brooklinen.com/pages/contact",
      kind: "partnerships",
    },
    note: "Home, US-led. Volume not captured.",
  },
  {
    slug: "jimmy-fairly",
    name: "Jimmy Fairly",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "2.2k",
    paidTierPct: 61.2,
    reason:
      "61% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, on about 2,000 posts",
    contact: {
      address: "contact@jimmyfairly.com",
      source: "https://www.jimmyfairly.com/pages/contact",
      kind: "general",
    },
    note: "Eyewear, French. US only 21.6%, so this is a market-entry conversation if it is anything.",
  },
  {
    slug: "hunter-boots",
    name: "Hunter Boots",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "2.4k",
    paidTierPct: 53.9,
    reason:
      "54% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, on about 2,400 posts",
    contact: {
      address: "customers@service.hunterboots.com",
      source: "https://hunterboots.com/",
      kind: "general",
    },
    note: "US 34.2%.",
  },
  {
    slug: "dolce-vita",
    name: "Dolce Vita",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "3.5k",
    paidTierPct: 53.8,
    reason:
      "71% of your creator content last year came from US creators, and half your partnerships were with people averaging more than 10,000 views a post",
    contact: {
      address: "social@dolcevita.com",
      source: "https://www.dolcevita.com/pages/contact",
      kind: "partnerships",
    },
    note: "Footwear. The most US-concentrated of the good-fit brands, which makes our creators easier to match.",
  },
  {
    slug: "beyond-yoga",
    name: "Beyond Yoga",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "1.1k",
    paidTierPct: 51.5,
    reason:
      "79% of your creator content last year came from US creators, on about 1,100 posts — a small programme, bought deliberately",
    routeIn: UNCHECKED,
    note: "Smallest programme on the list. Levi's-owned, so there may be a procurement layer.",
  },
  {
    slug: "bright-swimwear",
    name: "Bright Swimwear",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "1.4k",
    paidTierPct: 42.9,
    reason:
      "43% of your creator partnerships over the last year were with people averaging more than 10,000 views a post, on about 1,400 posts",
    contact: {
      address: "hello@brightswimwear.com",
      source: "https://www.brightswimwear.com/pages/contact",
      kind: "general",
    },
    note: "US 61.7%.",
  },
  {
    slug: "cecred",
    name: "CÉCRED",
    tier: 3,
    owner: "Gabi",
    postsPerYear: "5.5k",
    paidTierPct: 38.3,
    reason:
      "80% of your creator content last year came from US creators, which is a tighter market than most brands your size work in",
    contact: {
      address: "support@cecred.com",
      source: "https://cecred.com/",
      kind: "general",
    },
    note: "Hair. US 79.9%.",
  },
];

/**
 * What a tier means, said on the card.
 *
 * These were section headings, which grouped the list by category and buried
 * a 69% brand below a 21% one for being in the next tier down. The list is
 * ordered by whether a brand pays now (see lead.ts); the tier is context.
 */
export const TIERS: Record<1 | 2 | 3, string> = {
  1: "Austin — go in person",
  2: "Peppermayo's shape",
  3: "Next category over",
};

export function targetsFor(owner: Owner | "all"): readonly Target[] {
  return owner === "all" ? TARGETS : TARGETS.filter((t) => t.owner === owner);
}
