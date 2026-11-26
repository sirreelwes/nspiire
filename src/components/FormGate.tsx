import { HONEYPOT_FIELD, STAMP_FIELD, issueFormStamp } from "@/lib/signup/gate";

/**
 * The two inputs that tell a person from a bot, dropped into a public form.
 *
 * Everything visible about /brand/apply and /music stays exactly as it was —
 * no puzzle, no "prove you're human", no extra step. A real brand never learns
 * this is here. See lib/signup/gate.ts for what each one is for and what it
 * cannot do.
 *
 * A server component because it signs the stamp, which needs the secret. It
 * renders at request time, so the stamp is always this visitor's own; both
 * pages that use it are force-dynamic, which is what keeps a stamp from being
 * baked into a cached page and shared by everyone who lands on it.
 */
export function FormGate({ retry = false }: { retry?: boolean }) {
  return (
    <>
      <input type="hidden" name={STAMP_FIELD} value={issueFormStamp(retry)} />

      {/*
        Hidden three ways over: display:none for the eye, aria-hidden for a
        screen reader, tabIndex -1 so a keyboard cannot land on it. A bot
        reading the DOM for inputs to fill sees an ordinary text field.
      */}
      <div className="hidden" aria-hidden="true">
        <label>
          Referral code
          <input
            type="text"
            name={HONEYPOT_FIELD}
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </label>
      </div>
    </>
  );
}
