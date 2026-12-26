import { Check, LoaderCircle } from "lucide-react";
import { Page } from "../Frame.tsx";

const STEPS = ["Signing your agreement", "Opening your address", "Checking that it accepts USDC"] as const;

export const OpeningScreen = ({ step, isSlow }: { step: number; isSlow: boolean }) => (
  <Page title="Opening your address">
    <ol aria-live="polite" className="border-line border-b">
      {STEPS.map((name, index) => (
        <li
          key={name}
          className={`flex min-h-14 items-center justify-between border-line border-t ${index === step ? "font-medium" : "text-ink-2"}`}
        >
          {name}
          {index < step && <Check className="size-5 text-green" aria-label="Done" />}
          {index === step && (
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-label="Now" />
          )}
        </li>
      ))}
    </ol>
    {isSlow && (
      <p className="mt-4 text-ink-2">
        Slower than usual. You can close this page. We’ll continue when you return.
      </p>
    )}
  </Page>
);
