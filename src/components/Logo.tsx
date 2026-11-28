import styles from "./Logo.module.css";

/**
 * The Nspiire logo — blueprint brand mark.
 *
 * The arch is an SVG arc, not a CSS border-radius: see .arc in the stylesheet
 * for why. Its viewBox is in thousandths of an em with the springing line at
 * y=0, so it scales with font-size like everything else here.
 *
 * `size` sets the font-size the whole lockup is derived from; every dimension
 * inside is in em, so one number scales the mark. Colours come from
 * `--logo-ink` and `--logo-accent`, which default to the light-ground pair —
 * override them on any ancestor to invert or to go single-colour.
 *
 * Minimum sizes: 18 for the wordmark, 28 for the mark alone. Below those the
 * handle thins to under a pixel and the diagonal's gaps close up.
 */
interface LogoProps {
  /** Font size the lockup is built from, in px. Ignored when `fluid`. */
  size?: number;
  /** Span the container instead of a fixed size. See .fluid in the stylesheet. */
  fluid?: boolean;
  className?: string;
}

interface WordmarkProps extends LogoProps {
  /**
   * Letters set after the final E, in the same face and tracking — "D" makes
   * the wordmark read NSPIIRED. The handle and the N are untouched.
   */
  suffix?: string;
  /** What the mark is read as. Defaults to the product name. */
  label?: string;
}

function cx(...parts: (string | false | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

/** The full wordmark: NSPIIRE with the handle over the II. */
export function Logo({
  size = 26,
  fluid,
  className,
  suffix,
  label = "Nspiire",
}: WordmarkProps) {
  const word = (
    <span
      role="img"
      aria-label={label}
      className={cx(styles.word, fluid && styles.fluid, className)}
      style={fluid ? undefined : { fontSize: `${size}px` }}
    >
      <span className={styles.n}>N</span>
      SP
      <span className={styles.mark}>
        <svg
          aria-hidden="true"
          viewBox="80 -160 640 200"
          className={cx(styles.arc, styles.arcWord)}
        >
          <path d="M122.5,0 A392.53,392.53 0 0 1 667.5,0" />
        </svg>
        II
      </span>
      RE
      {suffix}
    </span>
  );
  return fluid ? <span className={styles.fluidWrap}>{word}</span> : word;
}

/**
 * The mark alone: the N wearing the handle. Two stems plus a diagonal is an N,
 * and with the diagonal held clear of both it reads as two uprights too.
 */
export function LogoMark({ size = 30, className }: LogoProps) {
  return (
    <span
      role="img"
      aria-label="Nspiire"
      className={cx(styles.word, styles.markOnly, className)}
      style={{ fontSize: `${size}px` }}
    >
      <span className={styles.mark}>
        <span className={styles.n}>N</span>
        <svg
          aria-hidden="true"
          viewBox="80 -160 625 200"
          className={cx(styles.arc, styles.arcMark)}
        >
          <path d="M122.5,0 A374.21,374.21 0 0 1 652.5,0" />
        </svg>
      </span>
    </span>
  );
}

/**
 * Plain words set in the wordmark's type — Jost 400, 0.3em tracking, the
 * logo's ink — for a line that should read as part of the lockup (the
 * "CAMPAIGNS" under NSPIIRED) without pretending to be the mark itself.
 */
export function LogoType({
  size = 26,
  className,
  children,
}: {
  size?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cx(styles.word, className)}
      style={{ fontSize: `${size}px` }}
    >
      {children}
    </span>
  );
}
