"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Goes and gets the page again when you come back to the app.
 *
 * Added to the home screen, Nspiire runs as a standalone app (manifest.ts
 * sets display: standalone, and layout.tsx sets appleWebApp.capable), and a
 * standalone app is one long-lived document. Switching away does not unload
 * it and coming back does not reload it — the phone freezes the page and
 * thaws the same one, at whatever it was showing when you left. Nothing in
 * the app asked the server anything in between, so a console left alone for
 * days reopens on days-old figures. Force-quitting was the only cure because
 * killing the app is the only thing that threw the document away.
 *
 * The server is not the problem and this does not try to fix it there: every
 * signed-in surface is force-dynamic and Vercel returns it `no-store`, so the
 * HTML is never stale. The staleness is entirely on this side — a page nobody
 * ever asks for again.
 *
 * So: notice the return, and ask.
 *
 *   under a minute away   nothing. Glancing at a text message and coming
 *                         straight back is not a reason to re-run every query
 *                         behind the page.
 *   away longer           router.refresh(), which re-runs the server
 *                         components and merges the new payload in place —
 *                         it keeps scroll position, open menus and anything
 *                         typed, so the page updates under you rather than
 *                         jumping back to the top.
 *   document hours old    a full reload. Refreshing only replaces the
 *                         content; the JavaScript stays whatever shipped the
 *                         day the document opened. Across a deploy that build
 *                         is gone, its chunks 404 and its server actions are
 *                         refused, so a document this old needs a new one,
 *                         not newer data in the old one.
 *
 * A reload is the one step here that can lose something, so it stands down
 * when there is unsent typing on the page (a half-written call in the
 * composer, say) and refreshes instead. Worst case that leaves old code
 * running a little longer, which is the cheaper mistake.
 */

/** Under this, treat it as a glance away, not a return. */
const REFRESH_AFTER_MS = 60_000;

/** Over this, the document itself is the stale thing, not its data. */
const RELOAD_AFTER_MS = 4 * 60 * 60 * 1000;

/**
 * Anything typed and unsent. `defaultValue` is what the server rendered, so
 * a field that differs from it is the person's own work. Deliberately blind
 * to hidden fields, which are ours and not theirs.
 */
function hasUnsentTyping(): boolean {
  const fields = document.querySelectorAll<
    HTMLInputElement | HTMLTextAreaElement
  >("input, textarea");

  for (const field of fields) {
    if (field instanceof HTMLInputElement && field.type === "hidden") continue;
    if (field.value !== field.defaultValue) return true;
  }

  return false;
}

export function OnReturn() {
  const router = useRouter();

  useEffect(() => {
    /* When this document started, not when this effect ran — the age that
       matters is the page's, and timeOrigin survives a remount. */
    const openedAt = performance.timeOrigin;
    let awaySince: number | null = null;

    const left = () => {
      /* First signal wins: hiding the app fires both blur and
         visibilitychange, and the earlier of the two is when they left. */
      awaySince ??= Date.now();
    };

    const back = () => {
      if (awaySince === null) return;
      const away = Date.now() - awaySince;
      awaySince = null;

      if (away < REFRESH_AFTER_MS) return;

      if (Date.now() - openedAt >= RELOAD_AFTER_MS && !hasUnsentTyping()) {
        window.location.reload();
        return;
      }

      router.refresh();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") left();
      else back();
    };

    /* visibilitychange is the standalone app being frozen and thawed; blur
       and focus are the same thing in a desktop window, which stays visible
       while another window is in front of it. */
    const onPageShow = (event: PageTransitionEvent) => {
      /* Restored from the back/forward cache: another frozen document, same
         problem. */
      if (event.persisted) back();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", left);
    window.addEventListener("focus", back);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", left);
      window.removeEventListener("focus", back);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [router]);

  return null;
}
