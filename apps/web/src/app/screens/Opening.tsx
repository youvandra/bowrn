import { Hourglass, LockOpen, PenLine, ShieldCheck, Users } from "lucide-react";
import { Notice } from "../../ui/Notice.tsx";
import { type Step, Steps } from "../../ui/Steps.tsx";
import { Page } from "../Frame.tsx";

const STEPS: Step[] = [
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
    <Steps steps={STEPS} current={step} />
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
