import type { Terms } from "@bowrn/sdk";
import { Alert } from "../../ui/Alert.tsx";
import { Button } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Page } from "../Shell.tsx";
import { dayAndTime, readable, xlmOf } from "../text.ts";

interface AgreeProps {
  terms: Terms;
  now: Date;
  isRestoring: boolean;
  back: string;
  error?: string | undefined;
  onAgree: () => void;
}

export function AgreeScreen({ terms, now, isRestoring, back, error, onAgree }: AgreeProps) {
  const after = (seconds: number) => dayAndTime(new Date(now.getTime() + seconds * 1000).toISOString());
  return (
    <Page
      title={
        isRestoring
          ? "Your address gets a fresh start."
          : "Your address opens now. The first deposit pays for it."
      }
      back={back}
      foot={
        <>
          <Alert>{error}</Alert>
          <Button onClick={onAgree}>{isRestoring ? "Agree and Restore" : "Agree and Open"}</Button>
          <p className="text-center text-note text-ink-2">Beta on the testnet. Not audited.</p>
        </>
      }
    >
      <Facts
        items={[
          ["You pay today", "Nothing"],
          ["From the first deposit", `${readable(terms.fee)} USDC, once`],
          ["You receive with it", xlmOf(terms.xlmReceived)],
          ["Deposit before", after(terms.idleSeconds)],
          ["Closes if unused", after(terms.idleSeconds + terms.graceSeconds)],
        ]}
      />
      <p className="mt-4 text-ink-2">
        Of the XLM, 1.5 stays locked as reserve. If the address closes unused, you owe nothing, and up to{" "}
        {readable(terms.maxLeftUsdc)} USDC and {xlmOf(terms.maxLeftXlm)} left inside go to bowrn. You can open
        it again.
      </p>
    </Page>
  );
}
