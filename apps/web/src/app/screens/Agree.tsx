import type { Terms } from "@bowrn/sdk";
import { CalendarClock, Coins, LockOpen } from "lucide-react";
import type { ReactNode } from "react";
import { type Block, Button } from "../../ui/Button.tsx";
import { Timeline } from "../../ui/Timeline.tsx";
import { Page } from "../Frame.tsx";
import { dayAndTime, readable, xlmOf } from "../text.ts";

interface AgreeProps {
  terms: Terms;
  now: Date;
  isRestoring: boolean;
  back: string | undefined;
  /** What went wrong, where something else has to change first. */
  notice: ReactNode;
  /** Whether agreeing can work at all for this person. */
  canAgree: boolean;
  block: Block | undefined;
  onAgree: () => void;
}

export function AgreeScreen({ terms, now, isRestoring, back, notice, canAgree, block, onAgree }: AgreeProps) {
  const after = (seconds: number) => dayAndTime(new Date(now.getTime() + seconds * 1000).toISOString());
  return (
    <Page
      title={isRestoring ? "Restore your address" : "Open your address"}
      back={back}
      foot={
        <>
          {notice}
          {canAgree && (
            <Button onClick={onAgree} block={block}>
              <LockOpen aria-hidden />
              {isRestoring ? "Agree & Restore" : "Agree & Open"}
            </Button>
          )}
          <p className="text-center text-note text-ink-2">
            Beta, not audited. By agreeing you accept the{" "}
            <a href="/terms" target="_blank" rel="noreferrer" className="underline underline-offset-4">
              Terms
            </a>{" "}
            and the{" "}
            <a href="/risks" target="_blank" rel="noreferrer" className="underline underline-offset-4">
              Risks
            </a>
            .
          </p>
        </>
      }
    >
      <Timeline
        moments={[
          {
            icon: LockOpen,
            when: "Now",
            value: "Free",
            text: "Your address accepts USDC, even with 0 XLM.",
          },
          {
            icon: Coins,
            when: "First deposit",
            value: `−${readable(terms.fee)} USDC`,
            text: `Taken once. ${xlmOf(terms.xlmReceived)} comes in return, and 1.5 of it stays locked as reserve.`,
          },
          {
            icon: CalendarClock,
            when: "If less arrives",
            value: "Free",
            text: `It pauses on ${after(terms.idleSeconds)} and closes on ${after(terms.idleSeconds + terms.graceSeconds)}. What is inside goes to bowrn, up to ${readable(terms.maxLeftUsdc)} USDC and ${xlmOf(terms.maxLeftXlm)}. You can open it again.`,
          },
        ]}
      />
    </Page>
  );
}
