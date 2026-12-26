import type { PaymentRequest } from "@bowrn/sdk";
import { useState } from "react";
import { FullAddress } from "../../ui/Address.tsx";
import { Alert } from "../../ui/Alert.tsx";
import { Button } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Choice, Field } from "../../ui/Field.tsx";
import { Panel } from "../../ui/Panel.tsx";
import type { Draft } from "../../wallet/payment.ts";
import { Page } from "../Frame.tsx";
import { readable } from "../text.ts";

export type SendErrors = Partial<Record<"to" | "amount" | "memo" | "all", string>>;

const MEMO_TYPES = [
  ["text", "Text"],
  ["id", "ID"],
  ["hash", "Hash"],
] as const;

interface SendProps {
  available: string;
  draft: Draft;
  errors: SendErrors;
  isBusy: boolean;
  onReview: (draft: Draft) => void;
}

export function SendScreen({ available, draft: initial, errors, isBusy, onReview }: SendProps) {
  const [draft, setDraft] = useState(initial);
  const change = (part: Partial<Draft>) => setDraft((before) => ({ ...before, ...part }));
  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        onReview(draft);
      }}
    >
      <Page
        title="Send USDC"
        back="/app"
        foot={
          <>
            <Alert>{errors.all}</Alert>
            <Button type="submit" disabled={isBusy}>
              {isBusy ? "Checking…" : "Review"}
            </Button>
          </>
        }
      >
        <div className="grid gap-5">
          <Field
            label="To"
            isCode
            placeholder="G…"
            autoComplete="off"
            spellCheck={false}
            required
            value={draft.to}
            error={errors.to}
            onChange={({ target }) => change({ to: target.value })}
          />
          <Field
            label="Amount in USDC"
            hint={`${readable(available)} available`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            required
            value={draft.amount}
            error={errors.amount}
            onChange={({ target }) => change({ amount: target.value })}
            beside={
              <Button look="quiet" onClick={() => change({ amount: readable(available) })}>
                Use All
              </Button>
            }
          />
          <Field
            label="Memo"
            hint="Only if the receiver gave you one. Exchanges usually do."
            autoComplete="off"
            value={draft.memo}
            error={errors.memo}
            onChange={({ target }) => change({ memo: target.value })}
            beside={
              <Choice
                label="Memo type"
                options={MEMO_TYPES}
                value={draft.memoType}
                onChange={({ target }) => change({ memoType: target.value as Draft["memoType"] })}
              />
            }
          />
        </div>
      </Page>
    </form>
  );
}

export type Receiver = "known" | "new" | "lookalike";
const RECEIVERS: Record<Receiver, string> = {
  known: "To an address you have paid before",
  new: "To an address you have never paid",
  lookalike: "This resembles an address in your activity, and it is a different one. Compare every group.",
};

interface ReviewProps {
  request: PaymentRequest;
  left: string;
  receiver: Receiver;
  isBusy: boolean;
  error: string | undefined;
  onSend: () => void;
}

export function ReviewScreen({ request, left, receiver, isBusy, error, onSend }: ReviewProps) {
  const amount = `${readable(request.amount)} USDC`;
  return (
    <Page
      title="Check your payment"
      back="/app/send"
      foot={
        <>
          <Alert>{error}</Alert>
          <Button onClick={onSend} disabled={isBusy}>
            {isBusy ? "Signing…" : `Send ${amount}`}
          </Button>
        </>
      }
    >
      <Panel className="mb-6">
        <h2 className={`mb-1 text-note ${receiver === "lookalike" ? "text-danger" : "text-ink-2"}`}>
          {RECEIVERS[receiver]}
        </h2>
        <FullAddress address={request.to} />
      </Panel>
      <Facts
        items={[
          ["Amount", amount],
          ["Memo", request.memo?.value ?? "None"],
          ["Network cost", "Under 0.01 XLM"],
          ["Left in your address", `${readable(left)} USDC`],
        ]}
      />
      <p className="mt-4 text-note text-ink-2">
        Payments on Stellar are final. Nobody can take this one back.
      </p>
    </Page>
  );
}
