/**
 * Is that link actually the post it is supposed to be?
 *
 * Deliberately dumb and total, for the same reason lib/deals/guardrails.ts is:
 * no model call, no judgement, just what the URL itself says. A creator pastes
 * a link to say "it's live", and the three ways that link is wrong in practice
 * are a profile instead of a post, somebody else's post, and a platform nobody
 * agreed to. All three are readable off the string.
 *
 * What this is NOT: proof. It does not fetch the URL, so it cannot know the
 * post exists, is public, is still up, carries the disclosure, or matches the
 * brief. Those need the platform APIs — and today only TikTok is connected,
 * and lib/tiktok/client.ts discards the post id and timestamp it would need.
 * Saying "checked" on the strength of a regex would be worse than saying
 * nothing, so every caller labels this as a look at the link, not a check of
 * the post.
 */

/** Mirrors the Platform enum in prisma/schema.prisma. Kept local so this file
 *  builds before `prisma generate` has run; change one, change both. */
export type PlatformName =
  | "INSTAGRAM"
  | "TIKTOK"
  | "YOUTUBE"
  | "X"
  | "FACEBOOK"
  | "SNAPCHAT"
  | "TWITCH"
  | "OTHER";

export interface PostedCheck {
  /** The platform the host names, or null if the URL would not parse. */
  platform: PlatformName | null;
  /** Whether this points at one post rather than a profile or a feed. */
  isPostUrl: boolean;
  /** The handle the URL itself carries. Null when the shape has no room for
   *  one — an Instagram permalink is /reel/<code> and names nobody. */
  handle: string | null;
  /** True/false against the creator's connected handles; null when the URL
   *  carries no handle to compare, which is not a failure. */
  handleMatches: boolean | null;
  /** Plain sentences, written to be shown to the creator as-is. */
  problems: string[];
}

function host(u: URL): string {
  return u.hostname.replace(/^www\./, "").toLowerCase();
}

function platformFor(h: string): PlatformName | null {
  if (h === "tiktok.com" || h.endsWith(".tiktok.com")) return "TIKTOK";
  if (h === "instagram.com" || h.endsWith(".instagram.com")) return "INSTAGRAM";
  if (h === "youtube.com" || h === "youtu.be" || h.endsWith(".youtube.com")) {
    return "YOUTUBE";
  }
  if (h === "x.com" || h === "twitter.com") return "X";
  if (h === "facebook.com" || h === "fb.watch") return "FACEBOOK";
  if (h === "snapchat.com") return "SNAPCHAT";
  if (h === "twitch.tv" || h.endsWith(".twitch.tv")) return "TWITCH";
  return null;
}

/** Strip the @ and case so "@Dani" and "dani" compare equal. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

/**
 * Pull the post shape out of a URL.
 *
 * The short-link hosts (vm.tiktok.com, youtu.be, fb.watch) are counted as post
 * URLs even though the path is an opaque code: they only ever point at one
 * piece of content, and refusing them would reject the link the share sheet
 * actually produces.
 */
function shapeOf(
  platform: PlatformName,
  h: string,
  path: string,
  search: URLSearchParams,
): { isPostUrl: boolean; handle: string | null } {
  const parts = path.split("/").filter(Boolean);

  switch (platform) {
    case "TIKTOK": {
      if (h === "vm.tiktok.com" || h === "vt.tiktok.com") {
        return { isPostUrl: parts.length > 0, handle: null };
      }
      // /@handle/video/123, /@handle/photo/123
      const at = parts.findIndex((p) => p.startsWith("@"));
      const handle = at >= 0 ? normalizeHandle(parts[at]) : null;
      const isPostUrl = parts.some((p) => p === "video" || p === "photo");
      return { isPostUrl, handle };
    }
    case "INSTAGRAM": {
      // Permalinks name the post, never the poster.
      const isPostUrl = ["p", "reel", "reels", "tv"].includes(parts[0] ?? "");
      return { isPostUrl, handle: null };
    }
    case "YOUTUBE": {
      if (h === "youtu.be") return { isPostUrl: parts.length > 0, handle: null };
      const isPostUrl =
        (parts[0] === "watch" && !!search.get("v")) ||
        ["shorts", "live", "embed"].includes(parts[0] ?? "");
      const at = parts.find((p) => p.startsWith("@"));
      return { isPostUrl, handle: at ? normalizeHandle(at) : null };
    }
    case "X": {
      // /handle/status/123
      const i = parts.indexOf("status");
      return {
        isPostUrl: i > 0 && !!parts[i + 1],
        handle: parts[0] ? normalizeHandle(parts[0]) : null,
      };
    }
    case "FACEBOOK": {
      if (h === "fb.watch") return { isPostUrl: parts.length > 0, handle: null };
      const isPostUrl =
        parts.includes("videos") ||
        parts.includes("posts") ||
        parts.includes("reel") ||
        parts[0] === "watch";
      return { isPostUrl, handle: null };
    }
    case "SNAPCHAT":
      return { isPostUrl: parts.includes("spotlight"), handle: null };
    case "TWITCH":
      return {
        isPostUrl: parts[0] === "videos" || parts.includes("clip"),
        handle: null,
      };
    default:
      return { isPostUrl: false, handle: null };
  }
}

/**
 * Read a posted link against the creator's connected accounts.
 *
 * `connected` is the creator's SocialAccount handles. A mismatch is reported
 * rather than refused: a creator can post from a second account they never
 * connected, and that is their business — but the brand is paying for a post
 * by the creator they chose, so it is worth saying out loud.
 */
export function checkPostedUrl(
  raw: string,
  connected: { platform: PlatformName | string; handle: string }[] = [],
): PostedCheck {
  const problems: string[] = [];
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return {
      platform: null,
      isPostUrl: false,
      handle: null,
      handleMatches: null,
      problems: ["That isn't a web address — paste the link to the live post."],
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return {
      platform: null,
      isPostUrl: false,
      handle: null,
      handleMatches: null,
      problems: ["That isn't a web address — paste the link to the live post."],
    };
  }

  const h = host(url);
  const platform = platformFor(h);
  if (!platform) {
    return {
      platform: null,
      isPostUrl: false,
      handle: null,
      handleMatches: null,
      problems: [
        `Nspiire doesn't recognise ${h}. Paste the link to the post on the platform you agreed to.`,
      ],
    };
  }

  const { isPostUrl, handle } = shapeOf(platform, h, url.pathname, url.searchParams);
  if (!isPostUrl) {
    problems.push(
      "That looks like a profile or a feed rather than one post. Open the post itself and copy its link.",
    );
  }

  let handleMatches: boolean | null = null;
  if (handle) {
    const mine = connected
      .filter((a) => String(a.platform) === platform)
      .map((a) => normalizeHandle(a.handle));
    if (mine.length > 0) {
      handleMatches = mine.includes(handle);
      if (!handleMatches) {
        problems.push(
          `That link is @${handle}, which isn't the ${
            mine.length > 1 ? "accounts" : "account"
          } you've connected here (${mine.map((m) => `@${m}`).join(", ")}).`,
        );
      }
    }
  }

  return { platform, isPostUrl, handle, handleMatches, problems };
}

/**
 * The platform's own id for the post, when the URL carries one.
 *
 * This is what makes real verification possible: a TikTok post URL contains
 * the video id, and that id can be looked for in the list of posts fetched
 * with the creator's OWN access token. The token is what proves the account is
 * theirs; the id is what proves it is that post.
 *
 * A share-sheet short link (vm.tiktok.com/ZMxxxx) does not carry the id — it
 * is behind a redirect — so this returns null and the caller asks for the full
 * link. Following the redirect would mean a request to tiktok.com on the
 * creator's behalf for something they can paste in ten seconds.
 */
export function postIdFromUrl(
  raw: string,
): { platform: PlatformName; id: string } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const h = host(url);
  const platform = platformFor(h);
  if (!platform) return null;
  const parts = url.pathname.split("/").filter(Boolean);

  const after = (key: string): string | null => {
    const i = parts.indexOf(key);
    const id = i >= 0 ? parts[i + 1] : undefined;
    return id && /^[0-9A-Za-z_-]+$/.test(id) ? id : null;
  };

  switch (platform) {
    case "TIKTOK": {
      const id = after("video") ?? after("photo");
      return id ? { platform, id } : null;
    }
    case "X": {
      const id = after("status");
      return id ? { platform, id } : null;
    }
    case "YOUTUBE": {
      if (h === "youtu.be") {
        const id = parts[0];
        return id && /^[0-9A-Za-z_-]+$/.test(id) ? { platform, id } : null;
      }
      const v = url.searchParams.get("v");
      if (v && /^[0-9A-Za-z_-]+$/.test(v)) return { platform, id: v };
      const id = after("shorts") ?? after("live") ?? after("embed");
      return id ? { platform, id } : null;
    }
    default:
      return null;
  }
}
