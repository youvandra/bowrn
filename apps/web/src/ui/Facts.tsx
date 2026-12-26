import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type Fact = readonly [name: string, value: ReactNode, icon?: LucideIcon];

/** Pairs of a name and a value, one line each. */
export const Facts = ({ items }: { items: Fact[] }) => (
  <dl>
    {items.map(([name, value, Icon]) => (
      <div key={name} className="flex items-center justify-between gap-6 border-line border-t py-3">
        <dt className="flex items-center gap-3 text-ink-2">
          {Icon && <Icon className="size-5 shrink-0" aria-hidden />}
          {name}
        </dt>
        <dd className="min-w-0 text-right font-medium tabular-nums wrap-anywhere">{value}</dd>
      </div>
    ))}
  </dl>
);
