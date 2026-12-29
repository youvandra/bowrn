import { ClipboardPaste, ClipboardX } from "lucide-react";
import { Button } from "./Button.tsx";
import { toast } from "./toast.ts";

/** Fills the field beside it with what was copied. */
export function PasteButton({ onText }: { onText: (text: string) => void }) {
  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return toast.show({ tone: "info", icon: ClipboardX, title: "There is nothing to paste" });
      onText(text);
    } catch {
      toast.show({
        tone: "problem",
        title: "Your browser blocks pasting",
        text: "Press and hold the field, and paste there.",
      });
    }
  };
  return (
    <Button look="quiet" aria-label="Paste" title="Paste" onClick={() => void paste()}>
      <ClipboardPaste aria-hidden />
    </Button>
  );
}
