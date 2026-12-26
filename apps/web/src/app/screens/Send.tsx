import type { PaymentRequest } from "@bowrn/sdk";
import {
  ArrowRight,
  ClipboardPaste,
  ClipboardX,
  Coins,
  Fuel,
  History,
  Send,
  StickyNote,
  TriangleAlert,
  UserCheck,
  UserPlus,
  Wallet,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { FullAddress } from "../../ui/Address.tsx";
import { Button } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Choice, Field } from "../../ui/Field.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Panel } from "../../ui/Panel.tsx";
import { RowButton, Rows } from "../../ui/Row.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { toast } from "../../ui/toast.ts";
import { type Draft, type DraftErrors, type DraftField, problemOf } from "../../wallet/payment.ts";
import { Page } from "../Frame.tsx";
import { readable } from "../text.ts";

const MEMO_TYPES = [
  ["text", "Text"],
  ["id", "ID"],
  ["hash", "Hash"],
] as const;

interface SendProps {
  available: string;
  draft: Draft;
  errors: DraftErrors;
  /** What went wrong that belongs to no field. */
  notice: ReactNode;
  isBusy: boolean;
  onErrors: (errors: DraftErrors) => void;
  onReview: (draft: Draft) => void;
}

export function SendScreen({
  available,
  draft: initial,
  errors,
  notice,
  isBusy,
  onErrors,
  onReview,
}: SendProps) {
  const [draft, setDraft] = useState(initial);
  const [wantsMemo, setWantsMemo] = useState(initial.memo !== "");
  const hasMemo = wantsMemo || errors.memo !== undefined;
  const form = useRef<HTMLFormElement>(null);
  const isAsked = useRef(false);
  // The answer to Review can take a moment. What it found wrong is where to go on, until something else is typed.
  useEffect(() => {
    if (!isAsked.current || Object.values(errors).every((error) => error === undefined)) return;
    isAsked.current = false;
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);
  // What was wrong with a field is over as soon as it changes.
  const change = (part: Partial<Draft>) => {
    isAsked.current = false;
    // A memo that was asked for stays open, also once its error is gone.
    if (hasMemo) setWantsMemo(true);
    setDraft((before) => ({ ...before, ...part }));
    const left = Object.entries(errors).filter(([field]) => !(field in part));
    onErrors(Object.fromEntries(left));
  };
  const check = (field: DraftField, value: Draft = draft) =>
    onErrors({ ...errors, [field]: problemOf(field, value, available) });
  const paste = async () => {
    try {
      const to = (await navigator.clipboard.readText()).trim();
      if (!to) return toast.show({ tone: "info", icon: ClipboardX, title: "There is nothing to paste" });
      change({ to });
      check("to", { ...draft, to });
    } catch {
      toast.show({
        tone: "problem",
        title: "Your browser blocks pasting",
        text: "Press and hold the field, and paste there.",
      });
    }
  };
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        isAsked.current = true;
        onReview(draft);
      }}
    >
      <Page
        title="Send USDC"
        back="/app"
        foot={
          <>
            {notice}
            <Button type="submit" disabled={isBusy}>
              {isBusy ? "Checking" : "Review"}
              {isBusy ? <Turning /> : <ArrowRight aria-hidden />}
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
            autoCapitalize="characters"
            spellCheck={false}
            value={draft.to}
            error={errors.to}
            onChange={({ target }) => change({ to: target.value })}
            onBlur={() => draft.to && check("to")}
            beside={
              <Button look="quiet" aria-label="Paste" title="Paste" onClick={() => void paste()}>
                <ClipboardPaste aria-hidden />
              </Button>
            }
          />
          <Field
            label="Amount in USDC"
            hint={`${readable(available)} available`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={draft.amount}
            error={errors.amount}
            onChange={({ target }) => change({ amount: target.value })}
            onBlur={() => draft.amount && check("amount")}
            beside={
              <Button look="quiet" onClick={() => change({ amount: readable(available) })}>
                Max
              </Button>
            }
          />
          {hasMemo ? (
            <Field
              label="Memo"
              hint="Exactly as the receiver gave it to you"
              autoComplete="off"
              autoFocus={wantsMemo && draft.memo === ""}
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
          ) : (
            <Rows>
              <RowButton icon={StickyNote} hint="Exchanges often need one" onClick={() => setWantsMemo(true)}>
                Add a Memo
              </RowButton>
            </Rows>
          )}
        </div>
      </Page>
    </form>
  );
}

/**
 * Whether this address is known. A lookalike comes with the one it could be mistaken for. Without the past payments
 * nobody can say: they are still being read, or they could not be.
 */
export type Receiver = { is: "known" | "new" | "reading" | "unread" } | { is: "lookalike"; known: string };

const RECEIVERS = {
  known: [UserCheck, "You have paid this address before"],
  new: [UserPlus, "You have never paid this address"],
  reading: [History, "Comparing it with your past payments"],
} as const;

function ReceiverPanel({ to, receiver }: { to: string; receiver: Receiver }) {
  if (receiver.is === "lookalike") {
    return (
      <Notice icon={TriangleAlert} title="This is not the address you know" className="mb-6">
        They begin and end alike, which is how thieves swap an address. The marked parts differ.
        <span className="mt-4 block text-ink-2">You are paying</span>
        <FullAddress address={to} unlike={receiver.known} />
        <span className="mt-3 block text-ink-2">From your activity</span>
        <FullAddress address={receiver.known} />
      </Notice>
    );
  }
  if (receiver.is === "unread") {
    return (
      <Notice icon={TriangleAlert} title="Compare every group yourself" className="mb-6">
        Your past payments can’t be read right now, so nobody checked for a lookalike address.
        <span className="mt-4 block text-ink-2">You are paying</span>
        <FullAddress address={to} />
      </Notice>
    );
  }
  const [Icon, text] = RECEIVERS[receiver.is];
  return (
    <Panel className="mb-6">
      <h2 className="mb-2 flex items-center gap-2 text-ink-2 text-note">
        <Icon className={`size-5 shrink-0 ${receiver.is === "known" ? "text-green" : ""}`} aria-hidden />
        {text}
      </h2>
      <FullAddress address={to} />
    </Panel>
  );
}

interface ReviewProps {
  request: PaymentRequest;
  left: string;
  receiver: Receiver;
  isBusy: boolean;
  notice: ReactNode;
  onSend: () => void;
}

export function ReviewScreen({ request, left, receiver, isBusy, notice, onSend }: ReviewProps) {
  const amount = `${readable(request.amount)} USDC`;
  return (
    <Page
      title="Check your payment"
      back="/app/send"
      foot={
        <>
          {notice}
          <Button onClick={onSend} disabled={isBusy}>
            {isBusy ? <Turning /> : <Send aria-hidden />}
            {isBusy ? "Signing" : `Send ${amount}`}
          </Button>
          <p className="text-center text-note text-ink-2">Final once sent. Nobody can take it back.</p>
        </>
      }
    >
      <ReceiverPanel to={request.to} receiver={receiver} />
      <Facts
        items={[
          ["Amount", amount, Coins],
          ["Memo", request.memo?.value ?? "None", StickyNote],
          ["Network cost", "Under 0.01 XLM", Fuel],
          ["You keep", `${readable(left)} USDC`, Wallet],
        ]}
      />
    </Page>
  );
}
