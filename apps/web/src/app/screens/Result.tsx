import { ArrowUpRight, Check, CircleHelp, LoaderCircle, X } from "lucide-react";
import type { ReactNode } from "react";
import { Alert } from "../../ui/Alert.tsx";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Page } from "../Frame.tsx";
import { readable, shortAddress } from "../text.ts";

export type Outcome = "sending" | "confirmed" | "failed" | "unknown";

const TEXTS: Record<Outcome, { title: (amount: string) => string; text: string }> = {
  sending: {
    title: (amount) => `Sending ${amount}`,
    text: "Signed and on its way. This usually takes about five seconds.",
  },
  confirmed: {
    title: (amount) => `${amount} sent`,
    text: "It is final on Stellar. An exchange can take longer to show it.",
  },
  failed: { title: () => "The network refused your payment", text: "Nothing left your address." },
  unknown: {
    title: () => "Your payment has no answer yet",
    text: "The connection dropped after you signed. The same payment is being checked, so it cannot leave twice.",
  },
};

const MARKS: Record<Outcome, ReactNode> = {
  sending: <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />,
  confirmed: <Check className="text-green" aria-hidden />,
  failed: <X className="text-danger" aria-hidden />,
  unknown: <CircleHelp aria-hidden />,
};

interface ResultProps {
  outcome: Outcome;
  amount: string;
  to: string;
  hash: string;
  explorer: string;
  error: string | undefined;
  onCheck: () => void;
}

export function ResultScreen({ outcome, amount, to, hash, explorer, error, onCheck }: ResultProps) {
  const { title, text } = TEXTS[outcome];
  return (
    <Page
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken">
            {MARKS[outcome]}
          </span>
          {title(`${readable(amount)} USDC`)}
        </span>
      }
      foot={
        <>
          <Alert>{error}</Alert>
          {outcome === "unknown" && <Button onClick={onCheck}>Check Again</Button>}
          <ButtonLink to="/app" look={outcome === "unknown" || outcome === "sending" ? "quiet" : "solid"}>
            Done
          </ButtonLink>
        </>
      }
    >
      <p role="status" className="mb-6 text-ink-2">
        {text}
      </p>
      <Facts
        items={[
          ["Amount", `${readable(amount)} USDC`],
          [
            "To",
            <span key="to" className="font-mono">
              {shortAddress(to)}
            </span>,
          ],
          [
            "Payment",
            <a
              key="hash"
              href={explorer + hash}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono underline underline-offset-4"
            >
              {`${hash.slice(0, 8)}…${hash.slice(-4)}`}
              <ArrowUpRight className="size-4" aria-label="opens a new tab" />
            </a>,
          ],
        ]}
      />
    </Page>
  );
}
