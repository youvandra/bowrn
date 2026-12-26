import { Info } from "lucide-react";
import { type CSSProperties, type ReactNode, useId } from "react";

interface ExplainedProps {
  /** What is always shown. Pressing it explains it. */
  label: ReactNode;
  children: ReactNode;
}

/** A line that can be asked about. The answer opens right under it, and stays until a press elsewhere or Escape. */
export function Explained({ label, children }: ExplainedProps) {
  const id = useId();
  const anchor = `--${id}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        style={{ anchorName: anchor } as CSSProperties}
        className="-my-2.5 flex min-h-11 items-center gap-2.5 hover:text-ink"
      >
        {label}
        <Info className="size-4" aria-label="Explain" />
      </button>
      <div
        id={id}
        popover="auto"
        role="note"
        style={{ positionAnchor: anchor } as CSSProperties}
        className="explained w-80 max-w-[calc(100vw-2.5rem)] rounded-card bg-surface p-5 text-ink shadow-toast ring-1 ring-line"
      >
        {children}
      </div>
    </>
  );
}
