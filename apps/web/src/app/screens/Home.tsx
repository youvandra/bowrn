import type { AddressStatus } from "@bowrn/sdk";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { RowFile, RowLink, Rows } from "../../ui/Row.tsx";
import { reminderOf } from "../calendar.ts";
import { Page } from "../Frame.tsx";
import { dayAndTime, dayOf, readable, xlmOf } from "../text.ts";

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
  const { title, text, actions } = describe(status, feeLeft);
  return (
    <Page title={title}>
      <p className="mb-6 text-ink-2">{text}</p>
      {notice}
      {actions}
      {trial}
      {status.state === "waiting" && <NextSteps {...status} />}
      <div className="mt-8 mb-2 flex items-center justify-between">
        <h2 className="font-medium">Latest activity</h2>
        <Link
          to="activity"
          className="-mr-3 grid min-h-11 items-center px-3 text-note text-ink-2 hover:text-ink"
        >
          See All
        </Link>
      </div>
      {activity}
    </Page>
  );
}

function describe(status: AddressStatus, feeLeft: string): Record<"title" | "text" | "actions", ReactNode> {
  const { state, usdc, xlm, depositBefore, closesAfter, events } = status;
  switch (state) {
    case "waiting":
      return {
        title: <Balance usdc={usdc} />,
        text: `${describeWait(usdc, feeLeft)}${depositBefore ? ` Deposit before ${dayAndTime(depositBefore)}.` : ""}`,
        actions: <Actions canSend={false} />,
      };
    case "active":
      return {
        title: <Balance usdc={usdc} />,
        text: `${xlmOf(xlm)}, of which 1.5 stays locked as reserve`,
        actions: <Actions canSend />,
      };
    case "frozen":
      return {
        title: "Your address is paused",
        text: `No deposit came in 30 days. Larger deposits are refused until you restore it.${closesAfter ? ` It closes after ${dayAndTime(closesAfter)}.` : ""}`,
        actions: <Again>Restore Address</Again>,
      };
    case "closed": {
      const closing = events.findLast(({ kind }) => kind === "address.closed");
      return {
        title: closing ? `Closed on ${dayOf(closing.at)}` : "This address is closed",
        text: "You owe nothing. A payment sent here now is refused by the network and stays with its sender.",
        actions: <Again>Open It Again</Again>,
      };
    }
  }
}

/** What helps while nothing has arrived. */
const NextSteps = ({ address, depositBefore }: AddressStatus) => (
  <Rows className="mt-6">
    <RowLink to="receive/exchange">Deposit from an Exchange</RowLink>
    {depositBefore && (
      <RowFile href={reminderOf(address, depositBefore)} name="bowrn.ics">
        Add to Calendar
      </RowFile>
    )}
  </Rows>
);

const Balance = ({ usdc }: { usdc: string }) => (
  <span className="block text-balance tabular-nums">
    {readable(usdc)} <span className="text-ink-2 text-title">USDC</span>
  </span>
);

/** Always the same two, at the same place. Send waits for the first deposit. */
const Actions = ({ canSend }: { canSend: boolean }) => (
  <div className="grid grid-cols-2 gap-2.5">
    <ButtonLink to="receive">Receive</ButtonLink>
    {canSend ? (
      <ButtonLink to="send" look="quiet">
        Send
      </ButtonLink>
    ) : (
      <Button disabled>Send</Button>
    )}
  </div>
);

const Again = ({ children }: { children: string }) => (
  <div className="grid">
    <ButtonLink to="agree">{children}</ButtonLink>
  </div>
);

function describeWait(usdc: string, feeLeft: string): string {
  if (hasNothing(usdc)) return "Open, and waiting for its first deposit.";
  const arrived = `${readable(usdc)} USDC arrived.`;
  if (hasNothing(feeLeft)) return `${arrived} Paying the opening fee now.`;
  return `${arrived} ${readable(feeLeft)} more pays the opening fee and turns on Send.`;
}
