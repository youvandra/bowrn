import type { Invoice } from "@bowrn/sdk";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  CircleSlash,
  Coins,
  Eye,
  HandCoins,
  Hourglass,
  Plus,
  ReceiptText,
  Tag,
  Users,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { Choice } from "../../ui/Choice.tsx";
import { CopyButton } from "../../ui/CopyButton.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { type Fact, Facts } from "../../ui/Facts.tsx";
import { Field } from "../../ui/Field.tsx";
import { Live } from "../../ui/Live.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { ShareButton } from "../../ui/ShareButton.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { hasPart, LONGEST_NOTE, missingOf } from "../../wallet/requests.ts";
import { Page } from "../Frame.tsx";
import { dayAndTime, readable } from "../text.ts";

const usdc = (amount: string) => `${readable(amount)} USDC`;

/** What became of a request, in a word or two. */
function resultOf(request: Invoice): string {
  if (hasPart(request)) return `${readable(request.received)} arrived`;
  return { open: "Waiting", paid: "Paid", taken: `${readable(request.received)} taken`, closed: "Closed" }[
    request.state
  ];
}
const ICONS = { open: Hourglass, paid: Check, taken: HandCoins, closed: CircleSlash } as const;

interface RequestsProps {
  requests: Invoice[];
  noteOf: (address: string) => string | undefined;
}

export const RequestsScreen = ({ requests, noteOf }: RequestsProps) => (
  <Page
    title="Requests"
    back="/app"
    foot={
      <ButtonLink to="/app/requests/new">
        <Plus aria-hidden />
        New Request
      </ButtonLink>
    }
  >
    {requests.length === 0 ? (
      <p className="text-ink-2">
        Ask for an exact amount and share the link. Each request has an address of its own, so you see which
        one was paid.
      </p>
    ) : (
      <ul className="border-line border-b">
        {requests.map((request) => {
          const { address, amount, state, createdAt } = request;
          const Icon = ICONS[state];
          return (
            <li key={address} className="border-line border-t">
              <Link
                to={`/app/requests/${address}`}
                className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 py-3.5 hover:text-green"
              >
                <span
                  className={`row-span-2 grid size-10 place-items-center rounded-full ${state === "paid" ? "bg-green text-canvas" : "bg-sunken"}`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 truncate font-medium">{noteOf(address) ?? "Request"}</span>
                <span className="text-right tabular-nums">{usdc(amount)}</span>
                <time dateTime={createdAt} className="text-note text-ink-2">
                  {dayAndTime(createdAt)}
                </time>
                <span className="text-right text-note text-ink-2">{resultOf(request)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    )}
  </Page>
);

const DAY = 86_400;
const TIMES = [
  { value: String(DAY), name: "1 Day" },
  { value: String(7 * DAY), name: "7 Days" },
  { value: String(30 * DAY), name: "30 Days" },
] as const;

export interface Wish {
  amount: string;
  note: string;
  payWithinSeconds: number;
}

interface NewRequestProps {
  problem: string | undefined;
  notice: ReactNode;
  isBusy: boolean;
  /** Others are ahead, and nothing is signed yet. */
  isInLine: boolean;
  block: Parameters<typeof Button>[0]["block"];
  onChange: () => void;
  onCheck: (amount: string) => void;
  onCreate: (wish: Wish) => void;
}

export function NewRequestScreen(props: NewRequestProps) {
  const { problem, notice, isBusy, isInLine, block, onChange, onCheck, onCreate } = props;
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [time, setTime] = useState<string>(TIMES[1].value);
  const form = useRef<HTMLFormElement>(null);
  const isAsked = useRef(false);
  useEffect(() => {
    if (problem && isAsked.current) form.current?.querySelector("input")?.focus();
    isAsked.current = false;
  }, [problem]);
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        isAsked.current = true;
        if (!isBusy && !block) onCreate({ amount, note: note.trim(), payWithinSeconds: Number(time) });
      }}
    >
      <Page
        title="Request USDC"
        back="/app/requests"
        foot={
          <>
            {notice}
            {isInLine && (
              <Notice icon={Users} title="Others are opening too">
                Addresses open one at a time. Keep this page open, and yours follows.
              </Notice>
            )}
            <Button type="submit" disabled={isBusy} block={block}>
              {isBusy ? "Opening an Address for It" : "Create Request"}
              {isBusy ? <Turning /> : <ArrowRight aria-hidden />}
            </Button>
          </>
        }
      >
        <div className="grid gap-5">
          <Field
            label="Amount in USDC"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            readOnly={isBusy}
            value={amount}
            error={problem}
            onChange={({ target }) => {
              setAmount(target.value);
              onChange();
            }}
            onBlur={() => amount && onCheck(amount)}
          />
          <Field
            label="What it is for"
            hint="Optional. Whoever has the link can read it"
            autoComplete="off"
            maxLength={LONGEST_NOTE}
            readOnly={isBusy}
            value={note}
            onChange={({ target }) => setNote(target.value)}
          />
          <Choice label="Pay within" options={TIMES} value={time} onChange={setTime} />
        </div>
      </Page>
    </form>
  );
}

interface RequestProps {
  request: Invoice;
  note: string | undefined;
  link: string;
  explorer: string;
  canShare: boolean;
  notice: ReactNode;
  isBusy: boolean;
  onClose: () => void;
}

export function RequestScreen(props: RequestProps) {
  const { request, note, link, explorer, canShare, notice, isBusy, onClose } = props;
  const { amount, state } = request;
  const isOpen = state === "open";
  return (
    <Page
      title={usdc(amount)}
      back="/app/requests"
      foot={
        isOpen && (
          <>
            {notice}
            <Closing request={request} isBusy={isBusy} onClose={onClose} />
          </>
        )
      }
    >
      <div className="mb-6 text-ink-2">
        <Progress request={request} />
      </div>
      {isOpen && (
        <div className="mb-6 grid auto-cols-fr grid-flow-col gap-2.5">
          <CopyButton text={link}>Copy Link</CopyButton>
          {canShare && (
            <ShareButton
              text={`Please pay ${usdc(amount)}${note ? ` for ${note}` : ""}: ${link}`}
              look="quiet"
            />
          )}
        </div>
      )}
      <Facts items={factsOf(request, note, link, explorer)} />
    </Page>
  );
}

function Progress({ request }: { request: Invoice }) {
  const { received, state } = request;
  if (hasPart(request))
    return <Live>{`${readable(received)} arrived, ${readable(missingOf(request))} is missing`}</Live>;
  if (state === "open") return <Live>Waiting for the payment</Live>;
  const results = {
    paid: "Paid. It is in your address.",
    taken: "You closed it before all of it arrived.",
    closed: "Closed without a payment. Its address refuses USDC now.",
  };
  return <p role="status">{results[state]}</p>;
}

function factsOf(request: Invoice, note: string | undefined, link: string, explorer: string): Fact[] {
  const { received, state, dueAt, hash } = request;
  const facts: Fact[] = note ? [["For", note, Tag]] : [];
  if (state === "open") {
    if (!hasPart(request)) facts.push(["Closes if unpaid", dayAndTime(dueAt), CalendarClock]);
    facts.push(["What they see", <Preview key="link" link={link} />, Eye]);
  }
  if (state === "taken") facts.push(["You took", usdc(received), Coins]);
  if (hash) facts.push(["Receipt", <Receipt key="hash" hash={hash} explorer={explorer} />, ReceiptText]);
  return facts;
}

/** Ends a request early. Whoever has the link cannot pay it any more, so it is asked for twice. */
function Closing({ request, isBusy, onClose }: Pick<RequestProps, "request" | "isBusy" | "onClose">) {
  const [isAsked, setAsked] = useState(false);
  const { received } = request;
  const texts = hasPart(request)
    ? {
        icon: HandCoins,
        label: `Take ${usdc(received)}`,
        title: `Take ${usdc(received)} and close it?`,
        text: `The missing ${readable(missingOf(request))} cannot be paid here any more.`,
        look: "solid" as const,
      }
    : {
        icon: X,
        label: "Cancel Request",
        title: "Cancel this request?",
        text: "Its link stops working, and Stellar refuses a payment that comes later.",
        look: "danger" as const,
      };
  const Icon = texts.icon;
  return (
    <>
      <Button look="quiet" onClick={() => setAsked(true)} disabled={isBusy}>
        {isBusy ? <Turning /> : <Icon aria-hidden />}
        {isBusy ? "Closing" : texts.label}
      </Button>
      {isAsked && (
        <Dialog icon={Icon} title={texts.title} text={texts.text} onClose={() => setAsked(false)}>
          <Button look="quiet" onClick={() => setAsked(false)}>
            Keep It Open
          </Button>
          <Button
            look={texts.look}
            onClick={() => {
              setAsked(false);
              onClose();
            }}
          >
            {texts.label}
          </Button>
        </Dialog>
      )}
    </>
  );
}

const OUT = "inline-flex min-h-6 items-center gap-1 underline underline-offset-4";
const Preview = ({ link }: { link: string }) => (
  <a href={link} target="_blank" rel="noreferrer" className={OUT}>
    Payment page
    <ArrowUpRight className="size-4" aria-label="opens a new tab" />
  </a>
);

/** The transaction on Stellar, for whoever wants to look it up. */
export const Receipt = ({ hash, explorer }: { hash: string; explorer: string }) => (
  <a href={explorer + hash} target="_blank" rel="noreferrer" className={`${OUT} font-mono`}>
    {`${hash.slice(0, 8)}…${hash.slice(-4)}`}
    <ArrowUpRight className="size-4" aria-label="opens a new tab" />
  </a>
);
