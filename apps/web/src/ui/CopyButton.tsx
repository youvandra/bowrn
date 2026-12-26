import { Check, Copy } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "./Button.tsx";
import { useCopy } from "./copy.ts";

type CopyButtonProps = Pick<ComponentProps<typeof Button>, "look" | "size"> & {
  text: string;
  children: string;
  onCopied?: () => void;
};

/** Copies a text, and shows on the button itself that it worked. */
export function CopyButton({ text, children, onCopied, ...look }: CopyButtonProps) {
  const { isCopied, copy } = useCopy(text);
  const Icon = isCopied ? Check : Copy;
  return (
    <Button {...look} onClick={() => void copy().then((isDone) => isDone && onCopied?.())}>
      <Icon key={String(isCopied)} className={isCopied ? "appear" : undefined} aria-hidden />
      <span aria-live="polite">{isCopied ? "Copied" : children}</span>
    </Button>
  );
}
