const MONTH = 30;

/** The thirty days an address waits for its first deposit, one line each. The ones that are left stand out. */
export const Days = ({ left, className = "" }: { left: number; className?: string }) => (
  <span aria-hidden className={`flex justify-between ${className}`}>
    {Array.from({ length: MONTH }, (_, day) => (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: a day is its place in the row
        key={day}
        style={{ transitionDelay: `${day * 25}ms` }}
        className={`h-4 w-0.75 rounded-full bg-current transition-opacity duration-300 ${day < MONTH - left ? "opacity-20" : ""}`}
      />
    ))}
  </span>
);
