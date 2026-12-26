import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface NoticeProps {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  /** What to do about it. */
  action?: ReactNode;
  className?: string;
}

/** Something that stays true until it is dealt with, beside what it is about. What passes is a toast. */
export const Notice = ({
  icon: Icon = CircleAlert,
  title,
  children,
  action,
  className = "",
}: NoticeProps) => (
  <div
    role="status"
    className={`appear flex items-start gap-3.5 rounded-control border border-amber bg-amber/15 p-4 ${className}`}
  >
    <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
    <div className="grid min-w-0 flex-1 gap-1">
      <p className="font-medium">{title}</p>
      {children && <div className="text-note">{children}</div>}
      {action && <div className="mt-2.5 flex flex-wrap gap-2.5">{action}</div>}
    </div>
  </div>
);
