import { useEffect, useState } from "react";
import { toast } from "./toast.ts";

const SHOWN_MS = 4000;

/** Copies a text, says for a moment that it worked, and answers whether it did. Where a browser forbids it, a toast says what to do. */
export function useCopy(text: string) {
  const [isCopied, setCopied] = useState(false);
  useEffect(() => {
    if (!isCopied) return;
    const timer = setTimeout(() => setCopied(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [isCopied]);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true);
        return true;
      },
      () => {
        toast.show({
          tone: "problem",
          title: "Your browser blocks copying",
          text: "Select the text and copy it yourself.",
        });
        return false;
      },
    );
  return { isCopied, copy };
}
