/**
 * The console's shared surfaces, as class strings.
 *
 * Plain strings in a plain module so a <Link>, a <button>, an <a> and an
 * <input> can all wear them without a wrapper component each, and so server
 * components can import them without crossing a client boundary. The
 * behaviour that needs React lives in Console.tsx.
 *
 * Why these and not components/Button's arch: the arch is the logo's handle
 * drawn in the accent colour. That is right on a poster and wrong on a white
 * dashboard, where the same accent is already carrying every figure and an
 * outline in it reads as one more number rather than as the thing to press.
 */
const CONTROL =
  "inline-flex items-center justify-center rounded-full font-medium transition-colors disabled:opacity-60";

const SIZES = {
  md: "h-12 px-7 text-base",
  /** For the one button on a page that is the whole point of the page. */
  lg: "h-14 px-8 text-lg",
} as const;

const TONES = {
  solid: "bg-[var(--orange)] text-white hover:bg-[var(--orange-deep)]",
  outline:
    "border border-[var(--line)] bg-white text-[var(--ink)] hover:border-[var(--orange)] hover:text-[var(--orange)]",
} as const;

export type ControlTone = keyof typeof TONES;
export type ControlSize = keyof typeof SIZES;

/** Class string for a console control, at a size. */
export function control(
  tone: ControlTone = "solid",
  size: ControlSize = "md",
): string {
  return `${CONTROL} ${SIZES[size]} ${TONES[tone]}`;
}

/** The one action on the page. */
export const SOLID = control("solid");

/** The alternative to it. */
export const OUTLINE = control("outline");

/**
 * A text input. Same height as the controls, so a field and the button that
 * submits it sit on one line without either being nudged.
 */
export const FIELD =
  "h-12 rounded-xl border border-[var(--line)] bg-white px-4 text-base text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-faint)] focus:border-[var(--orange)]";

/** The same, for a box that grows. */
export const FIELD_AREA =
  "rounded-xl border border-[var(--line)] bg-white px-4 py-3 text-base leading-snug text-[var(--ink)] outline-none transition-colors placeholder:text-[var(--ink-faint)] focus:border-[var(--orange)]";

/** Something went wrong, or something is being refused. */
export const ALERT =
  "rounded-xl border border-[var(--alert)] bg-white px-5 py-4 text-base leading-snug text-[var(--alert)]";

/** Something worth reading, that is not a problem. */
export const NOTE =
  "rounded-xl border border-[var(--sand)] bg-[var(--cream)] px-5 py-4 text-base leading-snug text-[var(--ink)]";
