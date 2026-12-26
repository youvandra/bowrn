import type { LucideIcon } from "lucide-react";

export type Point = readonly [icon: LucideIcon, text: string];

/** A few things to know before going on, each with its own sign. */
export const Points = ({ items }: { items: Point[] }) => (
  <ul className="grid gap-4">
    {items.map(([Icon, text]) => (
      <li key={text} className="flex items-center gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken">
          <Icon className="size-5" aria-hidden />
        </span>
        {text}
      </li>
    ))}
  </ul>
);
