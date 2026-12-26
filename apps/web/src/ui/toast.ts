import type { LucideIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

export interface Message {
  /** A problem is read aloud at once and stays longer. */
  tone: "good" | "problem" | "info";
  title: string;
  text?: string | undefined;
  icon?: LucideIcon;
}
export type Toast = Message & { id: number };

let shown: Toast | undefined;
let count = 0;
const listeners = new Set<() => void>();
const change = (next: Toast | undefined) => {
  shown = next;
  for (const listener of listeners) listener();
};

/** Something that just happened, said over the page for a moment. A new one takes the place of the last. */
export const toast = {
  show: (message: Message) => change({ ...message, id: ++count }),
  clear: () => change(undefined),
  /** After a move to another page, a problem of the page before is about nothing any more. */
  clearProblem: () => {
    if (shown?.tone === "problem") change(undefined);
  },
};

const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const useToast = () =>
  useSyncExternalStore(
    watch,
    () => shown,
    () => undefined,
  );
