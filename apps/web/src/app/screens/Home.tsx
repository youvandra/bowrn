import type { AddressStatus } from "@bowrn/sdk";
import type { ReactNode } from "react";
import { Box } from "../../ui/Box.tsx";
import { ButtonLink } from "../../ui/Button.tsx";
import { dayAndTime, dayOf, readable, shortAddress, xlmOf } from "../text.ts";

const hasNothing = (amount: string) => Number(amount) === 0;

interface HomeProps {
  status: AddressStatus;
  /** USDC still missing for the opening fee. "0" while it is being paid. */
  feeLeft: string;
  /** Something to deal with first. */
  notice: ReactNode;
  /** A way to try the wallet, where there is test money. */
  trial: ReactNode;
  activity: ReactNode;
}

/** What the address holds and what can be done with it. */
export function HomeScreen({ status, feeLeft, notice, trial, activity }: HomeProps) {
  const { state, address } = status;
  return (
    <div className="lg:grid lg:grid-cols-2 lg:items-center lg:gap-16">
      <div className="relative">
        <Box
          state={state}
          className="aspect-[5/4] max-h-[19.5rem] w-full md:max-h-none md:rounded-card lg:aspect-square lg:object-[12%]"
        />
        <p className="absolute -bottom-5 left-5 rounded-plate bg-surface px-3.5 py-2.5 font-mono shadow-plate">
          {shortAddress(address)}
        </p>
      </div>
      <div className="px-5 pt-11 pb-8 lg:px-0 lg:pt-0">
        {notice}
        {state === "waiting" && <Waiting status={status} feeLeft={feeLeft} />}
        {state === "active" && <Active status={status} />}
        {state === "frozen" && <Paused status={status} />}
        {state === "closed" && <Closed status={status} />}
        {trial}
        <div className="mt-6">{activity}</div>
      </div>
    </div>
  );
}

const Balance = ({ usdc, children }: { usdc: string; children: ReactNode }) => (
  <>
    <h1 className="text-balance font-medium tabular-nums">
      {readable(usdc)} <span className="text-ink-2 text-title">USDC</span>
    </h1>
    <p className="mt-2 mb-5 text-ink-2">{children}</p>
  </>
);

const Actions = ({ children }: { children: ReactNode }) => (
  <div className="grid grid-cols-2 gap-2.5">{children}</div>
);

function describeWait(usdc: string, feeLeft: string): string {
  if (hasNothing(usdc)) return "Open, and waiting for its first deposit.";
  const arrived = `${readable(usdc)} USDC arrived.`;
  if (hasNothing(feeLeft)) return `${arrived} Paying the opening fee now.`;
  return `${arrived} ${readable(feeLeft)} more pays the opening fee and turns on Send.`;
}

function Waiting({ status, feeLeft }: { status: AddressStatus; feeLeft: string }) {
  const { usdc, depositBefore } = status;
  return (
    <>
      <Balance usdc={usdc}>{describeWait(usdc, feeLeft)}</Balance>
      <Actions>
        <ButtonLink to="receive">Receive</ButtonLink>
        <ButtonLink to="receive/exchange" look="quiet">
          Exchange Guide
        </ButtonLink>
      </Actions>
      {depositBefore && <p className="mt-4 text-note">Deposit before {dayAndTime(depositBefore)}.</p>}
    </>
  );
}

const Active = ({ status: { usdc, xlm } }: { status: AddressStatus }) => (
  <>
    <Balance usdc={usdc}>{xlmOf(xlm)}, of which 1.5 stays locked as reserve</Balance>
    <Actions>
      <ButtonLink to="receive">Receive</ButtonLink>
      <ButtonLink to="send" look="quiet">
        Send
      </ButtonLink>
    </Actions>
  </>
);

const Paused = ({ status: { closesAfter } }: { status: AddressStatus }) => (
  <Notice title="Paused. No deposit came in 30 days.">
    <p>
      Larger deposits are refused until you restore it.
      {closesAfter && ` It closes after ${dayAndTime(closesAfter)}.`}
    </p>
    <ButtonLink to="agree">Restore Address</ButtonLink>
  </Notice>
);

const Closed = ({ status: { events } }: { status: AddressStatus }) => {
  const closing = events.findLast(({ kind }) => kind === "address.closed");
  return (
    <Notice title={closing ? `Closed on ${dayOf(closing.at)}` : "This address is closed"}>
      <p>You owe nothing. A payment sent here now is refused by the network and stays with its sender.</p>
      <ButtonLink to="agree">Open It Again</ButtonLink>
    </Notice>
  );
};

const Notice = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="grid gap-4 text-ink-2">
    <h1 className="text-ink text-title">{title}</h1>
    {children}
  </div>
);
