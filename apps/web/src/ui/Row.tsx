import { ChevronRight, Download } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

const ROW =
  "flex min-h-14 w-full items-center justify-between gap-4 border-line border-t text-left font-medium hover:text-green";

/** Lines that lead somewhere. The arrow says it is another page. */
export const Rows = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`border-line border-b ${className}`}>{children}</div>
);
export const RowLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className={ROW}>
    {children}
    <ChevronRight className="size-5 text-ink-2" aria-hidden />
  </Link>
);
/** Saves a file made in this page. */
export const RowFile = ({ href, name, children }: { href: string; name: string; children: ReactNode }) => (
  <a href={href} download={name} className={ROW}>
    {children}
    <Download className="size-5 text-ink-2" aria-hidden />
  </a>
);
export const RowButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className={ROW}>
    {children}
  </button>
);
