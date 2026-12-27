import { Share } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "./Button.tsx";
import { toast } from "./toast.ts";

type ShareButtonProps = Pick<ComponentProps<typeof Button>, "look" | "size"> & { text: string };

/** Opens the share sheet of the phone or computer. Not every browser has one, so ask before showing it. */
export function ShareButton({ text, ...look }: ShareButtonProps) {
  const share = () =>
    navigator.share({ text }).catch((error: unknown) => {
      // The person closed the sheet.
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.show({ tone: "problem", title: "Sharing did not work", text: "Copy the address and paste it." });
    });
  return (
    <Button {...look} onClick={() => void share()}>
      <Share aria-hidden />
      Share
    </Button>
  );
}
