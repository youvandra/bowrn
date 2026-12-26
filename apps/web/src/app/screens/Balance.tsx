import { useSprings } from "../../ui/useSprings.ts";
import { readable } from "../text.ts";

const SPRINGS = { shown: { pull: 60, damping: 1 } };

/** The balance. When it changes it counts to the new one, and it always ends at every decimal of it. */
export function Balance({ usdc }: { usdc: string }) {
  const amount = Number(usdc);
  const { shown } = useSprings({ shown: amount }, SPRINGS);
  return (
    <span className="block text-balance tabular-nums">
      {shown === amount ? readable(usdc) : readable(Math.max(shown, 0).toFixed(2))}{" "}
      <span className="text-ink-2 text-title">USDC</span>
    </span>
  );
}
