import type { ReactNode } from "react";

/** Something that belongs together, set apart from the page. */
export const Panel = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-control bg-sunken p-4 ${className}`}>{children}</div>
);
