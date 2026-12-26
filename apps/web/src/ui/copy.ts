import { useEffect, useState } from "react";

const SHOWN_MS = 4000;

/** Copies a text, and says for a moment whether that worked. */
export function useCopy(text: string) {
  const [result, setResult] = useState<"copied" | "blocked">();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [result]);
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => setResult("copied"),
      () => setResult("blocked"),
    );
  return { result, copy };
}
