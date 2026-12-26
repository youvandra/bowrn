import {
  Check,
  Hourglass,
  LoaderCircle,
  LockOpen,
  type LucideIcon,
  PenLine,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Notice } from "../../ui/Notice.tsx";
import { Page } from "../Frame.tsx";

const STEPS: { icon: LucideIcon; name: string }[] = [
  { icon: PenLine, name: "Signing" },
  { icon: LockOpen, name: "Opening on Stellar" },
  { icon: ShieldCheck, name: "Checking that USDC gets in" },
];

interface OpeningProps {
  step: number;
  isSlow: boolean;
  /** Others are ahead, and nothing is signed yet. */
  isInLine: boolean;
}

/** The letterbox beside it opens a little further with each step. */
export const OpeningScreen = ({ step, isSlow, isInLine }: OpeningProps) => (
  <Page title="Opening your address">
    <ol aria-live="polite" className="border-line border-b">
      {STEPS.map(({ icon: Icon, name }, index) => (
        <li
          key={name}
          className={`flex min-h-14 items-center gap-3.5 border-line border-t transition-colors duration-300 ${index === step ? "font-medium" : "text-ink-2"}`}
        >
          <Icon className={`size-5 ${index <= step ? "text-green" : ""}`} aria-hidden />
          <span className="flex-1">{name}</span>
          {index < step && <Check className="appear size-5 text-green" aria-label="Done" />}
          {index === step && (
            <LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-label="Now" />
          )}
        </li>
      ))}
    </ol>
    {isInLine && (
      <Notice icon={Users} title="Others are opening too" className="mt-6">
        Addresses open one at a time. Keep this page open, and yours follows.
      </Notice>
    )}
    {isSlow && (
      <Notice icon={Hourglass} title="Slower than usual" className="mt-6">
        You can close this page. We’ll continue when you return.
      </Notice>
    )}
  </Page>
);
