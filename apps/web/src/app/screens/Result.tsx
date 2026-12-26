import { Alert } from "../../ui/Alert.tsx";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Page } from "../Shell.tsx";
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
      title={title(`${readable(amount)} USDC`)}
      foot={
        <>
          <Alert>{error}</Alert>
          {outcome === "unknown" && <Button onClick={onCheck}>Check Again</Button>}
          <ButtonLink to="/app" look={outcome === "unknown" || outcome === "sending" ? "quiet" : "solid"}>
            Go Home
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
              className="font-mono underline underline-offset-4"
            >{`${hash.slice(0, 8)}…${hash.slice(-4)}`}</a>,
          ],
        ]}
      />
    </Page>
  );
}
