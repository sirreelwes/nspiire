"use client";

import { useState, useSyncExternalStore } from "react";
import { FIELD, FIELD_AREA, control } from "@/components/console-ui";

/**
 * One letter, opened when it is being written.
 *
 * It sits behind a disclosure rather than lying open on the card. Twenty-one
 * cards each showing an address field, an eleven-row textarea and four
 * buttons is a spreadsheet of forms — you cannot read the list at all, which
 * is the one thing the list is for. Closed, a card is a brand and an argument;
 * open, it is the one letter being written now.
 *
 * The body is a textarea because "review" means being able to change it.
 * Whatever is in the box is what the mail client opens with, so what is read
 * is what goes.
 *
 * Nothing here sends anything. Both buttons hand the draft to a real mailbox —
 * the operator's own — and the person presses send there. That keeps the rule
 * this product is built on true of outreach as well as deals, and it means the
 * email comes from a person's address with replies landing in a person's
 * inbox, which no sending integration would give us.
 *
 * The address is typed here and stored nowhere. We do not have these
 * addresses; a model must not invent them; and the tick is a personal
 * checklist in one browser, not a shared record. Both are honest limits and
 * both are labelled as such.
 */

const SENT_KEY = "nspiire.outreach.sent";
const CHANGED = "nspiire.outreach.changed";

function readSent(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * The tick, read the way React wants browser storage read.
 *
 * useSyncExternalStore rather than an effect that calls setState: the server
 * snapshot is null, so the first client render matches the server's and the
 * stored value arrives without a cascading render. `storage` covers the same
 * list open in another tab; the local event covers this one, which `storage`
 * does not fire for.
 */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

export function Letter({
  slug,
  subject,
  draft,
  to: published,
}: {
  slug: string;
  subject: string;
  draft: string;
  /** A published address, where the brand has one. Editable: it is a starting
   *  point, not a fact — a better name found later belongs in the box. */
  to?: string;
}) {
  const [to, setTo] = useState(published ?? "");
  const [body, setBody] = useState(draft);
  const [copied, setCopied] = useState(false);
  const sent = useSyncExternalStore(
    subscribe,
    () => readSent()[slug] ?? null,
    () => null,
  );

  const ready = to.includes("@");
  // Encoded, but with the @ left alone: %40 is legal in a mailto and some mail
  // clients still show it raw in the To field, which looks like a typo to the
  // person about to press send.
  const address = encodeURIComponent(to.trim()).replace(/%40/g, "@");
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const mailto = `mailto:${address}?${query}`;
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${address}&su=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;

  function mark() {
    try {
      const all = readSent();
      if (sent) delete all[slug];
      else all[slug] = new Date().toISOString();
      window.localStorage.setItem(SENT_KEY, JSON.stringify(all));
    } catch {
      // A browser with storage blocked still sends mail. Only the tick is lost.
    }
    window.dispatchEvent(new Event(CHANGED));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-base text-[var(--ink-soft)] underline underline-offset-4">
        {sent ? `Written ${sent.slice(0, 10)}` : "Write to them"}
      </summary>

      <div className="mt-4 flex flex-col gap-3 text-left">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium text-[var(--ink-soft)]">
          {published ? "Their address" : "Their address — paste the one you found"}
        </span>
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="nobody@example.com"
          className={FIELD}
        />
      </label>

      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium text-[var(--ink-soft)]">
          Subject: {subject}
        </span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={14}
          className={FIELD_AREA}
        />
      </label>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <a
          href={ready ? mailto : undefined}
          aria-disabled={!ready}
          className={`${control("solid")} ${ready ? "" : "pointer-events-none opacity-50"}`}
        >
          Open in mail
        </a>
        <a
          href={ready ? gmail : undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!ready}
          className={`${control("outline")} ${ready ? "" : "pointer-events-none opacity-50"}`}
        >
          Open in Gmail
        </a>
        <button type="button" onClick={copy} className={control("outline")}>
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          onClick={mark}
          className="text-base text-[var(--ink-soft)] underline underline-offset-4"
        >
          {sent ? `Sent ${sent.slice(0, 10)} — undo` : "Mark as sent"}
        </button>
      </div>

      {!ready && (
        <p className="text-sm text-[var(--ink-soft)]">
          No address yet, so the mail buttons are off. We don&apos;t hold these
          addresses and nothing here should guess one.
        </p>
      )}
      </div>
    </details>
  );
}
