import { Check, LoaderCircle, type LucideIcon } from "lucide-react";

export interface Step {
  icon: LucideIcon;
  name: string;
}

/** Work that is under way, and how far it is. */
export const Steps = ({ steps, current }: { steps: Step[]; current: number }) => (
  <ol aria-live="polite" className="border-line border-b">
    {steps.map(({ icon: Icon, name }, index) => (
      <li
        key={name}
        className={`flex min-h-14 items-center gap-3.5 border-line border-t transition-colors duration-300 ${index === current ? "font-medium" : "text-ink-2"}`}
      >
        <Icon className={`size-5 ${index <= current ? "text-green" : ""}`} aria-hidden />
        <span className="flex-1">{name}</span>
        {index < current && <Check className="appear size-5 text-green" aria-label="Done" />}
        {index === current && (
          <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-label="Now" />
        )}
      </li>
    ))}
  </ol>
);
