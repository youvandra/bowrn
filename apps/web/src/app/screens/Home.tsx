import type { AddressStatus } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { ArrowDownLeft, ArrowUpRight, CalendarPlus, CalendarX, Fuel, Lock, LockOpen } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { type Block, Button, ButtonLink } from "../../ui/Button.tsx";
import { Days } from "../../ui/Days.tsx";
import { Explained } from "../../ui/Explained.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Panel } from "../../ui/Panel.tsx";
import { reminderOf } from "../calendar.ts";
import { Page } from "../Frame.tsx";
import { dayAndTime, dayOf, readable, xlmOf } from "../text.ts";
import { Balance } from "./Balance.tsx";

const DAY_MS = 86_400_000;

interface HomeProps {
  status: AddressStatus;
  /** USDC the first deposit has to reach. */
  fee: string;
  /** Something to deal with first. */
  notice: ReactNode;
  /** A way to try the wallet, where there is test money. */
  trial: ReactNode;
  /** Something worth doing when there is time. */
  reminder: ReactNode;
  activity: ReactNode;
  /** Whether there is more of it than is shown here. */
  hasMore: boolean;
}

/** What the address holds and what can be done with it. */
export function HomeScreen({ status, fee, notice, trial, reminder, activity, hasMore }: HomeProps) {
  const isPaid = Number(status.usdc) >= Number(fee);
  const { title, text, actions } = describe(status, isPaid);
  return (
    <Page title={title}>
      <div className="mb-6 text-ink-2">{text}</div>
      {notice}
      {actions}
      {!isPaid && trial}
      {reminder}
      {status.state === "waiting" && !isPaid && <Wait {...status} fee={fee} />}
      <div className="mt-8 mb-2 flex min-h-11 items-center justify-between">
        <h2 className="font-medium">Activity</h2>
        {hasMore && (
          <Link
            to="activity"
            aria-label="See all activity"
            className="-mr-3 grid min-h-11 items-center px-3 text-note text-ink-2 hover:text-ink"
          >
            All
          </Link>
        )}
      </div>
      {activity}
    </Page>
  );
}

function describe(status: AddressStatus, isPaid: boolean): Record<"title" | "text" | "actions", ReactNode> {
  const { state, usdc, xlm, closesAfter, events } = status;
  switch (state) {
    case "waiting":
      return {
        title: <Balance usdc={usdc} />,
        text: (
          <Live>{isPaid ? "Arrived. Paying the opening fee" : "Open, waiting for its first deposit"}</Live>
        ),
        actions: <Actions block={NO_DEPOSIT} />,
      };
    case "active":
      return {
        title: <Balance usdc={usdc} />,
        text: <NetworkMoney xlm={xlm} />,
        actions: <Actions block={toUnits(usdc) === 0n ? NO_USDC : undefined} />,
      };
    case "frozen":
      return {
        title: "Your address is paused",
        text: (
          <>
            <p className="mb-6">No first deposit came in 30 days. Restore it before you send USDC here.</p>
            {closesAfter && <Facts items={[["Closes after", dayAndTime(closesAfter), CalendarX]]} />}
          </>
        ),
        actions: <Again>Restore</Again>,
      };
    case "closed": {
      const closing = events.findLast(({ kind }) => kind === "address.closed");
      return {
        title: closing ? `Closed on ${dayOf(closing.at)}` : "This address is closed",
        text: "You owe nothing. USDC sent here now is refused and stays with its sender.",
        actions: <Again>Open Again</Again>,
      };
    }
  }
}

/** Something that is going on by itself, with a light that shows it. */
const Live = ({ children }: { children: string }) => (
  <p role="status" className="flex items-center gap-2.5">
    <span className="live size-2.5 rounded-full bg-green" aria-hidden />
    {children}
  </p>
);

/** The XLM every Stellar address keeps locked: 1 for the address and 0.5 for USDC. */
const RESERVE = toUnits("1.5");

/** What is left to pay the network with. The rest of the XLM cannot be spent, so it is only told when asked. */
function NetworkMoney({ xlm }: { xlm: string }) {
  const held = toUnits(xlm);
  const spare = held > RESERVE ? held - RESERVE : 0n;
  const free = xlmOf(fromUnits(spare));
  return (
    <Explained
      label={
        <>
          <Fuel className="size-5" aria-hidden />
          {free} for network costs
        </>
      }
    >
      <p className="mb-3 font-medium">Your address holds {xlmOf(xlm)}</p>
      <Facts
        items={[
          ["Locked as reserve", xlmOf(fromUnits(held - spare)), Lock],
          ["For network costs", free, Fuel],
        ]}
      />
      <p className="text-note text-ink-2">A payment costs under 0.01 XLM.</p>
    </Explained>
  );
}

/** How far the first deposit is, and how much time it has. */
function Wait({ address, usdc, depositBefore, fee }: AddressStatus & { fee: string }) {
  const arrived = Number(usdc) / Number(fee);
  const left = depositBefore && Math.max(Math.ceil((Date.parse(depositBefore) - Date.now()) / DAY_MS), 0);
  return (
    <Panel className="mt-6 grid gap-5">
      <div>
        <p className="flex justify-between gap-4">
          <span className="font-medium">First deposit</span>
          <span className="text-ink-2 tabular-nums">
            {readable(usdc)} of {readable(fee)} USDC
          </span>
        </p>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-line">
          <div
            style={{ width: `${arrived * 100}%` }}
            className="h-full rounded-full bg-green transition-[width] duration-700 ease-out"
          />
        </div>
      </div>
      {depositBefore && left !== undefined && (
        <div>
          <p className="flex justify-between gap-4">
            <span className="font-medium">
              {left} {left === 1 ? "day" : "days"} left
            </span>
            <span className="text-ink-2">Before {dayAndTime(depositBefore)}</span>
          </p>
          <div className="mt-2.5 flex items-center gap-4">
            <Days left={Number(left)} className="flex-1 text-green" />
            <a
              href={reminderOf(address, depositBefore)}
              download="bowrn.ics"
              aria-label="Add to Calendar"
              title="Add to Calendar"
              className="-my-2 grid size-11 place-items-center rounded-control bg-surface hover:text-green"
            >
              <CalendarPlus className="size-5" aria-hidden />
            </a>
          </div>
        </div>
      )}
    </Panel>
  );
}

const NO_DEPOSIT: Block = {
  icon: Lock,
  label: "Send",
  title: "Send turns on after your first deposit",
  text: "It pays the opening fee and brings the XLM that sending needs.",
};
const NO_USDC: Block = {
  icon: Lock,
  label: "Send",
  title: "You have no USDC to send",
  text: "Send turns on as soon as some arrives.",
};

/** Always the same two, at the same place. Send says why it cannot be used yet. */
const Actions = ({ block }: { block: Block | undefined }) => (
  <div className="grid grid-cols-2 gap-2.5">
    <ButtonLink to="receive">
      <ArrowDownLeft aria-hidden />
      Receive
    </ButtonLink>
    {block ? (
      <Button block={block} />
    ) : (
      <ButtonLink to="send" look="quiet">
        <ArrowUpRight aria-hidden />
        Send
      </ButtonLink>
    )}
  </div>
);

const Again = ({ children }: { children: string }) => (
  <div className="grid">
    <ButtonLink to="agree">
      <LockOpen aria-hidden />
      {children}
    </ButtonLink>
  </div>
);
