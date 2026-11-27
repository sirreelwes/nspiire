/**
 * The lookbook link on a call.
 *
 * A call for a winter edit is mostly its pictures. "Make something wintry" and
 * "make something wintry that looks like these six pieces" are different jobs,
 * and only the second one can be reviewed fairly — so a brand needs somewhere
 * to point at the clothes.
 *
 * It is a LINK, not an upload, for the same reason `Submission.url` is: an
 * uploader is storage, rights and a moderation queue before it is a loop. A
 * fashion brand already has this URL — the edit is live on their own site.
 *
 * Everything here treats the string as hostile. It ends up in an `href` that
 * a creator clicks, so `javascript:` and `data:` have to die at the door
 * rather than at the point they are rendered.
 */

/** Long enough for any real collection URL with tracking junk on the end. */
export const MAX_LOOKBOOK_URL = 500;

/**
 * What a brand typed into something safe to put in an href, or null.
 *
 * Null is always a clean answer — the field is optional, and a call with no
 * lookbook is a call that simply does not show one. Nothing here throws, and
 * nothing half-fixes a bad string into a different address than the one that
 * was typed.
 */
export function normalizeLookbookUrl(
  raw: string | null | undefined,
): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_LOOKBOOK_URL) return null;

  // Brands paste "peppermayo.com/collections/winter" without a scheme far more
  // often than they paste a complete one. A missing scheme is a typing habit,
  // not a different address, so it gets https — but only when there is no
  // scheme at all. A string that names one keeps it, and is then judged on it.
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const candidate = hasScheme
    ? trimmed
    : `https://${trimmed.replace(/^\/+/, "")}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  // The whole point of this function. `javascript:alert(1)` parses perfectly
  // well; it just must never reach an href.
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  // A hostname with no dot is a typo ("https://winter") or something local,
  // never a public lookbook a creator can open.
  if (!url.hostname.includes(".")) return null;

  // Credentials in a lookbook URL are either a mistake or an attempt to make
  // one address read as another ("https://peppermayo.com@evil.example").
  if (url.username || url.password) return null;

  const out = url.toString();
  return out.length > MAX_LOOKBOOK_URL ? null : out;
}

/**
 * "peppermayo.com" — what to SHOW for a link, so a creator can see where they
 * are about to be sent before they tap it. Never the raw URL: a collection
 * link with campaign parameters on it is 200 characters of noise.
 */
export function lookbookHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
