import Link from "next/link";
import { DOCUMENTS, type PublishedDocument } from "@/lib/legal/documents";

/**
 * The tick-box that makes a document binding.
 *
 * ONE BOX IS ONE CONSENT ACT, covering the documents it names in its own
 * label. Two documents in one box is for documents that genuinely go together
 * — the terms and the privacy policy are both "the rules" and nobody reads
 * them as separable. Anything the law wants consented to on its own gets its
 * own <Agree>: an auto-renewal does (California's ARL requires consent to a
 * renewal to be taken separately from the rest of the contract), and so does
 * the payment-agency appointment, which is asked for at its own moment on its
 * own page.
 *
 * Three things it does that a plain checkbox would not, each a requirement
 * rather than a nicety:
 *
 *   1. `required`, and never pre-ticked. Consent given on somebody's behalf is
 *      not consent, and a pre-ticked box is the most common single reason an
 *      acceptance is thrown out.
 *   2. Links the documents it names, so "disclosed before agreeing" is true of
 *      this page and not merely of a route the person could have visited.
 *   3. Names them in the label. A box reading "I agree to the terms" beside no
 *      terms is evidence about how the rest was presented.
 *
 * The wire format is a single `agree` field whose value lists the documents
 * covered. Unticked, a checkbox submits nothing at all — so a missing box
 * fails towards "agreed to nothing", which is the only safe direction.
 */
export function Agree({
  documents,
  children,
}: {
  documents: PublishedDocument[];
  children?: React.ReactNode;
}) {
  return (
    <label className="mt-2 flex items-start gap-3">
      <input
        type="checkbox"
        name="agree"
        value={documents.join(",")}
        required
        className="mt-0.5 size-4 shrink-0 rounded border-neutral-400 dark:border-neutral-600"
      />
      <span className="text-sm leading-snug text-neutral-600 dark:text-neutral-400">
        {children ?? (
          <>
            I agree to the{" "}
            {documents.map((id, i) => (
              <span key={id}>
                {i > 0 && (i === documents.length - 1 ? " and the " : ", ")}
                <Link
                  href={DOCUMENTS[id].href}
                  target="_blank"
                  className="underline underline-offset-4"
                >
                  {DOCUMENTS[id].title}
                </Link>
              </span>
            ))}
            .
          </>
        )}
      </span>
    </label>
  );
}
