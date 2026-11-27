"use client";

import { useFormStatus } from "react-dom";
import {
  type ControlSize,
  OUTLINE,
  SOLID,
  control,
} from "@/components/console-ui";

/* Re-exported so a page that needs a control and a pending button imports
   from one place; the strings themselves, and the reasoning behind them,
   live in console-ui.ts. */
export { SOLID, OUTLINE };

/**
 * A submit button that says what it is doing.
 *
 * Same reasoning as components/SubmitButton — a server action behind a full
 * round trip looks broken if the button sits there unchanged, and a second
 * tap runs it twice — in the console's own clothes.
 */
export function ConsoleSubmit({
  children,
  pending,
  variant = "solid",
  size = "md",
  className,
  name,
  value,
}: {
  children: React.ReactNode;
  /** Label while the form is in flight, e.g. "Choosing…". */
  pending: string;
  variant?: "solid" | "outline";
  size?: ControlSize;
  className?: string;
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={status.pending}
      aria-busy={status.pending || undefined}
      className={`${control(variant, size)} ${className ?? ""}`}
    >
      {status.pending ? pending : children}
    </button>
  );
}
