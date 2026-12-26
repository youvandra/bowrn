import type { AddressStatus } from "@bowrn/sdk";
import type { Transfer } from "../../wallet/history.ts";
import { dayAndTime, readable, shortAddress } from "../text.ts";

type Event = AddressStatus["events"][number];

const NAMES: Record<Event["kind"], string> = {
  "address.opened": "Address opened",
  "address.restored": "Address restored",
  "address.activated": "Opening fee paid",
  "address.frozen": "Address paused",
  "address.closed": "Address closed",
};

interface Entry {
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
    const entry = { id, hash, at, name: NAMES[kind] };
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
        amount: `${direction === "in" ? "+" : "−"}${readable(amount)} USDC`,
        detail: `${direction === "in" ? "From" : "To"} ${shortAddress(other)}`,
      }),
    );
  return [...own, ...moved].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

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
      .map(({ id, hash, at, name, amount, detail }) => (
        <li key={id} className="border-line border-t">
          <a href={explorer + hash} className="grid grid-cols-[1fr_auto] gap-x-4 py-3.5 hover:bg-sunken">
            <span className="font-medium">{name}</span>
            <span className="text-right tabular-nums">{amount}</span>
            <time dateTime={at} className="text-note text-ink-2">
              {dayAndTime(at)}
            </time>
            <span className="text-right text-note text-ink-2">{detail}</span>
          </a>
        </li>
      ))}
  </ul>
);
