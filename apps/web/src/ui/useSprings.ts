import { useEffect, useRef, useState } from "react";

/** How hard a value is pulled to its target, and how much it swings past it. 1 does not. */
interface Spring {
  pull: number;
  damping: number;
}

const LONGEST_STEP = 1 / 30;
const isStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Motion {
  value: number;
  speed: number;
}

/** Where a value is after a moment. It ends exactly at its target, with no speed left. */
function step({ value, speed }: Motion, target: number, { pull, damping }: Spring, seconds: number): Motion {
  const faster = speed + (pull * (target - value) - 2 * damping * Math.sqrt(pull) * speed) * seconds;
  const hasArrived = Math.abs(target - value) < 0.001 && Math.abs(faster) < 0.01;
  return hasArrived ? { value: target, speed: 0 } : { value: value + faster * seconds, speed: faster };
}

/**
 * Values that follow their targets like something with weight. They start at their targets, so nothing waits for a
 * movement to be seen, and a new target in the middle of one continues from there.
 */
export function useSprings<Name extends string>(
  targets: Record<Name, number>,
  springs: Record<Name, Spring>,
): Record<Name, number> {
  const [values, setValues] = useState(targets);
  const moving = useRef({ values: targets, speeds: {} as Partial<Record<Name, number>> });
  const goal = JSON.stringify(targets);

  useEffect(() => {
    const wanted = JSON.parse(goal) as Record<Name, number>;
    const names = Object.keys(wanted) as Name[];
    const show = (next: Record<Name, number>) => {
      moving.current.values = next;
      setValues(next);
    };
    if (isStill()) return show(wanted);

    let frame = 0;
    let before = performance.now();
    const move = (now: number) => {
      const seconds = Math.min((now - before) / 1000, LONGEST_STEP);
      before = now;
      const { values, speeds } = moving.current;
      const next = { ...values };
      for (const name of names) {
        const { value, speed } = step(
          { value: values[name], speed: speeds[name] ?? 0 },
          wanted[name],
          springs[name],
          seconds,
        );
        next[name] = value;
        speeds[name] = speed;
      }
      show(next);
      if (names.some((name) => next[name] !== wanted[name] || speeds[name]))
        frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [goal, springs]);
  return values;
}
