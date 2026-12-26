import type { LucideIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

interface DialogProps {
  icon: LucideIcon;
  title: string;
  text: string;
  /** What to press, the safest first. */
  children: ReactNode;
  onClose: () => void;
}

/** A question that has to be answered before anything else. It comes up from the bottom of a phone. */
export function Dialog({ icon: Icon, title, text, children, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => dialog.current?.showModal(), []);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog by itself
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onClose={onClose}
      onClick={({ target, currentTarget }) => target === currentTarget && currentTarget.close()}
      className="dialog m-auto w-full max-w-[27rem] rounded-card bg-canvas text-ink max-md:mb-0 max-md:max-w-none max-md:rounded-b-none"
    >
      <div className="grid gap-5 p-6 max-md:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <span className="grid size-12 place-items-center rounded-full bg-danger/10 text-danger">
          <Icon aria-hidden />
        </span>
        <div className="grid gap-2">
          <h2 id={`${id}-title`} className="text-title">
            {title}
          </h2>
          <p id={`${id}-text`} className="text-ink-2">
            {text}
          </p>
        </div>
        <div className="grid gap-2.5">{children}</div>
      </div>
    </dialog>
  );
}
