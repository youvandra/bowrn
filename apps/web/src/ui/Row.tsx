import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

const ROW =
  "group flex min-h-14 w-full items-center gap-3.5 border-line border-t text-left font-medium hover:text-green disabled:text-ink-2";

interface RowProps {
  /** One of ours, or the address of a picture that belongs to someone else. */
  icon: LucideIcon | string;
  children: string;
  /** When this is needed, at the end of the line. */
  hint?: string;
}

const Name = ({ icon: Icon, children, hint }: RowProps) => (
  <>
    {typeof Icon === "string" ? (
      <img src={Icon} alt="" className="size-8 shrink-0 rounded-plate" />
    ) : (
      <Icon className="size-5 shrink-0 text-ink-2 group-hover:text-green" aria-hidden />
    )}
    <span className="flex-1">{children}</span>
    {hint && <span className="font-normal text-ink-2 text-note">{hint}</span>}
  </>
);

/** Lines that lead somewhere. The arrow says it is another page. */
export const Rows = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`border-line border-b ${className}`}>{children}</div>
);
export const RowLink = ({ to, ...row }: RowProps & { to: string }) => (
  <Link to={to} className={ROW}>
    <Name {...row} />
    <ChevronRight
      className="size-5 text-ink-2 transition-transform duration-150 group-hover:translate-x-0.5"
      aria-hidden
    />
  </Link>
);
export const RowButton = ({
  onClick,
  disabled,
  ...row
}: RowProps & { onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className={ROW}>
    <Name {...row} />
  </button>
);
