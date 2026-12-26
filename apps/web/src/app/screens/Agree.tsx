import type { Terms } from "@bowrn/sdk";
import { Alert } from "../../ui/Alert.tsx";
import { Button } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Page } from "../Frame.tsx";
import { dayAndTime, readable, xlmOf } from "../text.ts";

interface AgreeProps {
  terms: Terms;
  now: Date;
  isRestoring: boolean;
  back: string | undefined;
  error?: string | undefined;
  onAgree: () => void;
}

export function AgreeScreen({ terms, now, isRestoring, back, error, onAgree }: AgreeProps) {
  const after = (seconds: number) => dayAndTime(new Date(now.getTime() + seconds * 1000).toISOString());
  return (
    <Page
      title={isRestoring ? "Restore your address" : "Open your address"}
      back={back}
      foot={
        <>
          <Alert>{error}</Alert>
          <Button onClick={onAgree}>{isRestoring ? "Agree and Restore" : "Agree and Open"}</Button>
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
      <p className="mb-6 text-ink-2">It accepts USDC right away. The first deposit pays for it.</p>
      <Facts
        items={[
          ["You pay today", "Nothing"],
          ["From the first deposit", `${readable(terms.fee)} USDC, once`],
          ["You receive with it", xlmOf(terms.xlmReceived)],
          ["Deposit before", after(terms.idleSeconds)],
          ["Closes if unused", after(terms.idleSeconds + terms.graceSeconds)],
        ]}
      />
      <p className="mt-4 text-note text-ink-2">
        Of the XLM, 1.5 stays locked as reserve. If the address closes unused, you owe nothing, and up to{" "}
        {readable(terms.maxLeftUsdc)} USDC and {xlmOf(terms.maxLeftXlm)} left inside go to bowrn. You can open
        it again.
      </p>
    </Page>
  );
}
