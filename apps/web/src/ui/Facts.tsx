import type { ReactNode } from "react";

/** Pairs of a name and a value, one line each. */
export const Facts = ({ items }: { items: (readonly [name: string, value: ReactNode])[] }) => (
  <dl>
    {items.map(([name, value]) => (
      <div key={name} className="flex justify-between gap-6 border-line border-t py-3">
        <dt className="text-ink-2">{name}</dt>
        <dd className="text-right font-medium tabular-nums">{value}</dd>
      </div>
    ))}
  </dl>
);
