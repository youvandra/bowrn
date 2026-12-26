import type { AddressStatus } from "@bowrn/sdk";
import { ArrowDownLeft, ArrowUpRight, CloudOff, Lock, LockOpen, type LucideIcon, Pause } from "lucide-react";
import { Notice } from "../../ui/Notice.tsx";
import type { Transfer } from "../../wallet/transfers.ts";
import { dayAndTime, readable, shortAddress } from "../text.ts";

type Event = AddressStatus["events"][number];

const NAMES: Record<Event["kind"], string> = {
  "address.opened": "Address opened",
  "address.restored": "Address restored",
  "address.activated": "Opening fee paid",
  "address.frozen": "Address paused",
  "address.closed": "Address closed",
};

const ICONS: Record<Event["kind"], LucideIcon> = {
  "address.opened": LockOpen,
  "address.restored": LockOpen,
  "address.activated": ArrowUpRight,
  "address.frozen": Pause,
  "address.closed": Lock,
};

interface Entry {
  icon: LucideIcon;
  id: string;
  hash: string;
  at: string;
  name: string;
  amount?: string;
  detail?: string;
}

/** One list out of what bowrn did and what Stellar recorded, newest first. The opening fee is in both. */
function entriesOf(events: Event[], transfers: Transfer[]): Entry[] {
  const fees = new Map(events.map(({ kind, hash }) => [hash, kind === "address.activated"]));
  const own = events.map(({ id, kind, hash, at }): Entry => {
    const entry = { id, hash, at, name: NAMES[kind], icon: ICONS[kind] };
    const fee = transfers.find((transfer) => transfer.hash === hash && transfer.direction === "out");
    return fee
      ? { ...entry, amount: `−${readable(fee.amount)} USDC`, detail: "1.6\u00a0XLM came with it" }
      : entry;
  });
  const moved = transfers
    .filter(({ hash }) => !fees.has(hash))
    .map(
      ({ id, hash, at, direction, other, amount }): Entry => ({
        id,
        hash,
        at,
        name: direction === "in" ? "Received" : "Sent",
        icon: direction === "in" ? ArrowDownLeft : ArrowUpRight,
        amount: `${direction === "in" ? "+" : "−"}${readable(amount)} USDC`,
        detail: `${direction === "in" ? "From" : "To"} ${shortAddress(other)}`,
      }),
    );
  return [...own, ...moved].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export const countOf = (events: Event[], transfers: Transfer[]) => entriesOf(events, transfers).length;

/** Payments are read from Stellar itself, so they can be missing while the rest is there. */
export const MissingPayments = () => (
  <Notice icon={CloudOff} title="Stellar isn’t answering" className="mb-4">
    Some payments may be missing here. Your balance is not affected.
  </Notice>
);

interface ActivityProps {
  events: Event[];
  transfers: Transfer[];
  explorer: string;
  most?: number;
}

export const ActivityList = ({ events, transfers, explorer, most }: ActivityProps) => (
  <ul className="border-line border-b">
    {entriesOf(events, transfers)
      .slice(0, most)
      .map(({ id, hash, at, name, amount, detail, icon: Icon }) => (
        <li key={id} className="border-line border-t">
          <a
            href={explorer + hash}
            target="_blank"
            rel="noreferrer"
            className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 py-3.5 hover:text-green"
          >
            <span className="row-span-2 grid size-10 place-items-center rounded-full bg-sunken">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="font-medium">{name}</span>
            <span className="text-right tabular-nums">{amount}</span>
            <time dateTime={at} className="text-note text-ink-2">
              {dayAndTime(at)}
            </time>
            <span className="text-right text-note text-ink-2">{detail}</span>
            <span className="sr-only">Opens in a new tab</span>
          </a>
        </li>
      ))}
  </ul>
);
