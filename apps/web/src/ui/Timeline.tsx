import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface Moment {
  icon: LucideIcon;
  when: string;
  /** What it costs or brings, in a few words. */
  value?: string;
  text: ReactNode;
}

/** What happens, in the order it happens. */
export const Timeline = ({ moments }: { moments: Moment[] }) => (
  <ol>
    {moments.map(({ icon: Icon, when, value, text }) => (
      <li
        key={when}
        className="group relative grid grid-cols-[auto_1fr] gap-x-4 pb-7 last:pb-0 before:absolute before:top-10 before:bottom-0 before:left-5 before:w-px before:bg-line last:before:hidden"
      >
        <span className="grid size-10 place-items-center rounded-full bg-sunken">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="pt-2">
          <p className="flex flex-wrap justify-between gap-x-4 font-medium">
            <span>{when}</span>
            {value && <span className="tabular-nums">{value}</span>}
          </p>
          <p className="mt-1 text-note text-ink-2">{text}</p>
        </div>
      </li>
    ))}
  </ol>
);
