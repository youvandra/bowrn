import { BowrnError, type Openings } from "@bowrn/sdk";
import { Clock, Hourglass, Pause } from "lucide-react";
import { useEffect, useState } from "react";
import { whenOf } from "../app/text.ts";
import type { Block } from "../ui/Button.tsx";
import { toast } from "../ui/toast.ts";
import { explain, type Failure } from "./explain.ts";

/** Says what just failed, unless it stays on the page. */
export function showFailure(error: unknown) {
  const { title, text, kind } = explain(error);
  if (kind !== "stays") toast.show({ tone: "problem", title, text });
}

/** What has to be dealt with before another try, for a notice on the page. */
export function stayingFailure(error: unknown): Failure | undefined {
  const failure = error ? explain(error) : undefined;
  return failure?.kind === "stays" ? failure : undefined;
}

/** Blocks a button until the limit it ran into is over. Then the button comes back by itself. */
export function useLimit(error: unknown): Block | undefined {
  const until = error instanceof BowrnError ? error.retryAt : undefined;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const timer = setTimeout(() => setNow(Date.now()), until.getTime() - Date.now() + 500);
    return () => clearTimeout(timer);
  }, [until]);
  if (!until || until.getTime() <= now) return undefined;
  const { title, text } = explain(error);
  return { icon: Clock, label: `Available ${whenOf(until)}`, title, text };
}

/** Blocks opening while there is no place for a new address. */
export const PLACES: Record<Openings, Block | undefined> = {
  accepting: undefined,
  full: {
    icon: Hourglass,
    label: "Every place is taken",
    title: "Every place is taken",
    text: "This button turns on by itself when a place comes free.",
  },
  paused: {
    icon: Pause,
    label: "New addresses are paused",
    title: "New addresses are paused",
    text: "This button turns on by itself when they are back. Open addresses keep working.",
  },
};
