import { prisma } from "@/lib/prisma";
import { fetchRecentPosts, TikTokError, type TikTokPost } from "@/lib/tiktok/client";
import { freshAccessToken } from "@/lib/tiktok/sync";
import { parseTerms } from "@/lib/deals/terms";
import { postIdFromUrl, type PlatformName } from "./posted";

/**
 * Did the post actually go up, and does it carry what the brand asked for?
 *
 * The real check, as opposed to the look at the link in ./posted.ts. It works
 * because of one fact: the post id is in the TikTok URL, and the list of posts
 * is fetched with the CREATOR'S OWN access token. The token is what proves the
 * account is theirs, the id is what proves it is that post, and nothing here
 * takes the creator's word for either.
 *
 * What it still cannot do, and says so in every verdict:
 *
 *  - **Only TikTok.** It is the one platform connected. An Instagram or
 *    YouTube link is recorded and reported as uncheckable, not as a problem.
 *  - **Disclosure is only half visible.** TikTok's branded-content toggle puts
 *    "Paid partnership" on the post as a SETTING, not as caption text, and the
 *    Display API does not expose it. So a missing caption marker means "we
 *    cannot see one", never "they failed to disclose".
 *  - **Requirements are only what the brand wrote down.** There is no field
 *    for required hashtags, so they are read out of the brief's own free text.
 *    A requirement expressed in prose ("mention it's limited edition") is not
 *    something this can check, and it does not pretend otherwise.
 *  - **Counts are a reading, not a property.** They move every hour.
 */

/** How far back to look. Three pages of 20. A creator who has posted more than
 *  this since is reported as "not in the last 60", which is a different thing
 *  from "not on the account" — see `exhaustive`. */
const SCAN = 60;

/**
 * Caption markers that count as a disclosure.
 *
 * Deliberately narrow: these are the forms the FTC's endorsement guidance and
 * TikTok's own branded-content policy name. "#collab", "#partner" and
 * "#gifted" are NOT here — they are the ambiguous ones the FTC specifically
 * calls insufficient, and treating them as a pass would tell a brand a post
 * was compliant when it is the kind that draws a letter.
 */
const DISCLOSURE_MARKERS = [
  "#ad",
  "#ads",
  "#advert",
  "#advertisement",
  "#sponsored",
  "#paidpartnership",
  "#paidad",
  "paid partnership",
  "paid promotion",
];

export type VerifyOutcome =
  | "verified"
  | "not_found"
  | "unsupported"
  | "unlinked"
  | "needs_full_link"
  | "error";

export interface PostVerification {
  outcome: VerifyOutcome;
  /** ISO. A verdict is about a moment, and a week-old one may be wrong. */
  checkedAt: string;
  /** Where this came from, the same way metrics.ts labels every figure. */
  source: "tiktok-api" | "none";
  platform: PlatformName | null;
  postId: string | null;
  /** What the platform says, not what the creator said. */
  postedAt: string | null;
  /** True when the whole public history was scanned, so absence is conclusive. */
  exhaustive: boolean;
  stats: {
    views: number;
    likes: number;
    comments: number;
    shares: number;
  } | null;
  requirements: {
    /** Each tag or mention the brand wrote in the brief, and whether the
     *  caption carries it. */
    expected: { token: string; found: boolean }[];
    /** True = a marker is in the caption. False = none visible, which is not
     *  the same as undisclosed. Null = the caption could not be read. */
    disclosure: boolean | null;
    captionRead: boolean;
  };
  /** Plain sentences, written to be shown to a person as they are. */
  notes: string[];
}

/* ------------------------------------------------------- pure helpers */

/** At most this many, so a brief that is mostly hashtags stays a brief rather
 *  than becoming a checklist. Counted across every brief, not per brief. */
const MAX_TOKENS = 12;

/**
 * A hashtag or mention.
 *
 * Dots are legal INSIDE a handle (@wine.blind) and not at the end of one, so
 * the last character has to be alphanumeric or an underscore. Without that,
 * "tag @maisonlavande." captures the full stop that ended the sentence, and
 * the caption check then reports a brand as un-tagged in a post that tagged
 * them perfectly — telling a brand the creator broke the brief.
 */
const TOKEN = /[#@][A-Za-z0-9_](?:[A-Za-z0-9_.]{0,48}[A-Za-z0-9_])?/g;

/**
 * The tags and mentions the brand actually wrote down.
 *
 * Read out of the brief's free text because there is no structured field for
 * them, and inventing one would mean asking every brand to fill it in before
 * any of this works. Capped, deduped and lowercased; a brief that is mostly
 * hashtags is a brief, not a checklist.
 */
export function expectedTokens(...briefs: (string | null | undefined)[]): string[] {
  const found = new Set<string>();
  for (const brief of briefs) {
    if (!brief || found.size >= MAX_TOKENS) continue;
    for (const m of brief.matchAll(TOKEN)) {
      found.add(m[0].toLowerCase());
      if (found.size >= MAX_TOKENS) break;
    }
  }
  return [...found];
}

/** Is a disclosure marker visible in the caption? See DISCLOSURE_MARKERS for
 *  why the ambiguous tags are not in the list. */
export function hasDisclosure(caption: string): boolean {
  const c = caption.toLowerCase();
  return DISCLOSURE_MARKERS.some((m) => c.includes(m));
}

/** Does the caption carry each thing the brand asked for? Substring, not word
 *  match: "#summerdrop2026" satisfies a brief asking for "#summerdrop", which
 *  is how creators actually extend a campaign tag. */
export function checkRequirements(
  caption: string | undefined,
  expectedList: string[],
): PostVerification["requirements"] {
  if (caption == null) {
    return {
      expected: expectedList.map((token) => ({ token, found: false })),
      disclosure: null,
      captionRead: false,
    };
  }
  const c = caption.toLowerCase();
  return {
    expected: expectedList.map((token) => ({ token, found: c.includes(token) })),
    disclosure: hasDisclosure(caption),
    captionRead: true,
  };
}

function blank(
  outcome: VerifyOutcome,
  notes: string[],
  platform: PlatformName | null = null,
  postId: string | null = null,
): PostVerification {
  return {
    outcome,
    checkedAt: new Date().toISOString(),
    source: "none",
    platform,
    postId,
    postedAt: null,
    exhaustive: false,
    stats: null,
    requirements: { expected: [], disclosure: null, captionRead: false },
    notes,
  };
}

/* ------------------------------------------------------- the check */

export interface VerifyInput {
  creatorId: string;
  postedUrl: string;
  /** The brand's own words about what it wanted — Call.deliverables and
   *  terms.deliverables, whichever exist. */
  briefs: (string | null | undefined)[];
  /** When the brand approved the cut. A post that predates it is an older
   *  video being passed off as the work, which is worth saying. */
  acceptedAt?: Date | null;
}

export async function verifyPostedUrl(
  input: VerifyInput,
): Promise<PostVerification> {
  const expected = expectedTokens(...input.briefs);
  const ref = postIdFromUrl(input.postedUrl);

  if (!ref) {
    return blank("needs_full_link", [
      "That link doesn't carry a post id — it's probably a short share link. Open the post and copy the full address so it can be checked.",
    ]);
  }
  if (ref.platform !== "TIKTOK") {
    return blank(
      "unsupported",
      [
        `Nspiire can only check TikTok posts today — ${ref.platform.toLowerCase()} isn't connected, so this is recorded on the creator's word.`,
      ],
      ref.platform,
      ref.id,
    );
  }

  const account = await prisma.socialAccount.findFirst({
    where: { creatorId: input.creatorId, platform: "TIKTOK", refreshToken: { not: null } },
    select: { id: true, handle: true },
  });
  if (!account) {
    return blank(
      "unlinked",
      [
        "This creator hasn't connected their TikTok, so there's no way to confirm the post from the platform.",
      ],
      ref.platform,
      ref.id,
    );
  }

  let posts: TikTokPost[];
  try {
    const token = await freshAccessToken(account.id);
    posts = await fetchRecentPosts(token, SCAN);
  } catch (e) {
    const why = e instanceof TikTokError ? e.message : "TikTok didn't answer";
    return blank("error", [`Couldn't reach TikTok to check: ${why}.`], ref.platform, ref.id);
  }

  // Fewer than we asked for means we saw the whole public history, so not
  // finding it is conclusive rather than a window problem.
  const exhaustive = posts.length < SCAN;
  const post = posts.find((p) => p.id === ref.id);

  if (!post) {
    return {
      ...blank("not_found", [], ref.platform, ref.id),
      source: "tiktok-api",
      exhaustive,
      requirements: checkRequirements(undefined, expected),
      notes: [
        exhaustive
          ? `That post isn't among @${account.handle}'s public posts. It may have been taken down, set to private, or posted from another account.`
          : `That post isn't in @${account.handle}'s last ${SCAN} public posts. If it's older than that, it can't be confirmed this way.`,
      ],
    };
  }

  const requirements = checkRequirements(
    post.captionAvailable ? (post.caption ?? "") : undefined,
    expected,
  );
  const notes: string[] = [
    `Confirmed on @${account.handle}'s account${
      post.postedAt ? `, posted ${post.postedAt.toLocaleDateString()}` : ""
    }.`,
  ];

  if (input.acceptedAt && post.postedAt && post.postedAt < input.acceptedAt) {
    notes.push(
      "The post is dated before the brand approved the cut, so it may be an older video rather than the work.",
    );
  }
  if (!requirements.captionRead) {
    notes.push(
      "TikTok didn't return the caption this time, so the hashtags and the disclosure couldn't be read.",
    );
  } else {
    const missing = requirements.expected.filter((e) => !e.found).map((e) => e.token);
    if (missing.length > 0) {
      notes.push(`The caption doesn't mention ${missing.join(", ")}.`);
    }
    if (requirements.disclosure === false) {
      notes.push(
        "No #ad or #sponsored in the caption. TikTok's own paid-partnership toggle doesn't show up here, so this isn't proof it's undisclosed — worth a look at the post itself.",
      );
    }
  }

  return {
    outcome: "verified",
    checkedAt: new Date().toISOString(),
    source: "tiktok-api",
    platform: "TIKTOK",
    postId: post.id,
    postedAt: post.postedAt?.toISOString() ?? null,
    exhaustive,
    stats: {
      views: post.viewCount,
      likes: post.likeCount,
      comments: post.commentCount,
      shares: post.shareCount,
    },
    requirements,
    notes,
  };
}

/** One line for a human, off a stored verdict. Kept here so the creator page,
 *  the brand page and the console cannot drift into three vocabularies for
 *  the same five outcomes. */
export function verdictLine(v: PostVerification | null): string {
  if (!v) return "Not checked yet.";
  switch (v.outcome) {
    case "verified": {
      const missing = v.requirements.expected.filter((e) => !e.found).length;
      if (!v.requirements.captionRead) return "Post confirmed; caption unreadable.";
      if (missing > 0) return `Post confirmed; ${missing} thing${missing === 1 ? "" : "s"} missing from the caption.`;
      if (v.requirements.disclosure === false) return "Post confirmed; no disclosure visible in the caption.";
      return "Post confirmed.";
    }
    case "not_found":
      return v.exhaustive ? "Not on the account." : "Not found in recent posts.";
    case "unsupported":
      return "Can't be checked — platform isn't connected.";
    case "unlinked":
      return "Can't be checked — no TikTok connected.";
    case "needs_full_link":
      return "Needs the full post link.";
    case "error":
      return "TikTok couldn't be reached.";
  }
}

/**
 * Verify one submission and store the verdict against it.
 *
 * Does NO authorization of its own. Every caller scopes the submission to its
 * own audience first — the session's creator, the session's brand, or
 * requireOperator() — and passes an id it has already proved it may touch.
 * Putting the scoping in here would mean three callers trusting one function
 * to know which of three audiences was asking.
 *
 * The requirements come from the brand's own words: the deal's terms, plus the
 * call this deal was born from when there was one. A deal typed in by hand has
 * only the terms, which is correct — there was no call to quote.
 */
export async function verifyAndStore(
  submissionId: string,
): Promise<PostVerification | null> {
  const sub = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      postedUrl: true,
      reviewedAt: true,
      deal: {
        select: {
          creatorId: true,
          terms: true,
          fromApplication: {
            select: { call: { select: { title: true, deliverables: true } } },
          },
        },
      },
    },
  });
  if (!sub?.postedUrl) return null;

  const terms = parseTerms(sub.deal.terms);
  const call = sub.deal.fromApplication?.call;
  const verdict = await verifyPostedUrl({
    creatorId: sub.deal.creatorId,
    postedUrl: sub.postedUrl,
    briefs: [terms.deliverables, call?.deliverables, call?.title],
    acceptedAt: sub.reviewedAt,
  });

  await prisma.submission.update({
    where: { id: sub.id },
    data: {
      verification: verdict as unknown as object,
      verifiedAt: new Date(),
    },
  });
  return verdict;
}

/** Read a stored verification column back. Unknown shapes come back null
 *  rather than throwing: an old or hand-edited row must not break a page. */
export function readVerification(value: unknown): PostVerification | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<PostVerification>;
  return typeof v.outcome === "string" && typeof v.checkedAt === "string"
    ? (value as PostVerification)
    : null;
}
