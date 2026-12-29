import { BowrnError, type Invoice } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { StrKey } from "@stellar/stellar-sdk";
import { QueryClient, QueryClientProvider, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Coins,
  Droplets,
  ReceiptText,
  RotateCw,
  StickyNote,
  Tag,
  Waypoints,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { useLocation } from "react-router";
import { Frame, Page } from "../app/Frame.tsx";
import { Receipt } from "../app/screens/Requests.tsx";
import { dayAndTime, readable } from "../app/text.ts";
import { FullAddress } from "../ui/Address.tsx";
import { Button } from "../ui/Button.tsx";
import { CopyButton } from "../ui/CopyButton.tsx";
import { type Fact, Facts } from "../ui/Facts.tsx";
import { Live } from "../ui/Live.tsx";
import type { Pose } from "../ui/letterbox/Letterbox.tsx";
import { Panel } from "../ui/Panel.tsx";
import { Qr } from "../ui/Qr.tsx";
import { Turning } from "../ui/Turning.tsx";
import { config } from "../wallet/config.ts";
import { explain } from "../wallet/explain.ts";
import { showFailure, useLimit } from "../wallet/failure.ts";
import { hasPart, missingOf, readLink, useRequest } from "../wallet/requests.ts";
import { createBowrn } from "../wallet/wallet.ts";

const client = new QueryClient({
  defaultOptions: { queries: { retry: (count, error) => count < 2 && !(error instanceof BowrnError) } },
});

/** What someone sees who was asked to pay. They need no account here, and any wallet or exchange will do. */
export function PayPage() {
  const { hash } = useLocation();
  const { address, note } = readLink(hash);
  useEffect(() => {
    document.title = "Pay with USDC · bowrn";
  }, []);
  return (
    <QueryClientProvider client={client}>
      {StrKey.isValidEd25519PublicKey(address) ? (
        <Asked key={address} address={address} note={note} />
      ) : (
        <Lost title="This link is not complete">Copy all of it, or ask for it again.</Lost>
      )}
    </QueryClientProvider>
  );
}

const Lost = ({ title, children }: { title: string; children: ReactNode }) => (
  <Frame box="closed" hasBoxOnPhone>
    <Page title={title}>
      <div className="grid gap-6 text-ink-2">{children}</div>
    </Page>
  </Frame>
);

function Asked({ address, note }: { address: string; note: string | undefined }) {
  const { data, error, isFetching, refetch } = useRequest(address);
  if (data) return <Known request={data} note={note} />;
  if (error instanceof BowrnError && error.code === "not_found")
    return <Lost title="No request at this link">Copy all of it, or ask for it again.</Lost>;
  if (error) {
    const { title, text } = explain(error);
    return (
      <Lost title={title}>
        <p>{text}</p>
        <Button onClick={() => void refetch()} disabled={isFetching}>
          {isFetching ? <Turning /> : <RotateCw aria-hidden />}
          Try Again
        </Button>
      </Lost>
    );
  }
  return (
    <Frame box="loading" hasBoxOnPhone>
      <Page title={<span className="sr-only">Loading the request</span>}>
        <div role="status" className="waiting-shape h-60" />
      </Page>
    </Frame>
  );
}

const POSES: Record<Invoice["state"], Pose> = {
  open: "waiting",
  paid: "active",
  taken: "closed",
  closed: "closed",
};

function Known({ request, note }: { request: Invoice; note: string | undefined }) {
  const { address, amount, received, state, dueAt, hash } = request;
  const isPart = hasPart(request);
  const missing = `${readable(missingOf(request))} USDC`;
  const whole = `${readable(amount)} USDC`;
  const purpose: Fact[] = note ? [["For", note, Tag]] : [];
  if (state !== "open") {
    return (
      <Frame box={POSES[state]} hasBoxOnPhone>
        <Page title={state === "paid" ? `${whole} paid` : "This request is closed"}>
          <p role="status" className="mb-6 text-ink-2">
            {state === "paid"
              ? "It went on to whoever asked for it. Nobody can pay it twice."
              : "Do not pay it. Stellar refuses USDC sent to its address."}
          </p>
          <Facts
            items={[
              ...purpose,
              ...(hash
                ? [
                    [
                      "Receipt",
                      <Receipt key="hash" hash={hash} explorer={config.explorer} />,
                      ReceiptText,
                    ] as const,
                  ]
                : []),
            ]}
          />
        </Page>
      </Frame>
    );
  }
  return (
    <Frame box={isPart ? "active" : "waiting"}>
      <Page title={`Pay ${isPart ? missing : whole}`}>
        <div className="mb-6 text-ink-2">
          <Live>
            {isPart ? `${readable(received)} of ${readable(amount)} arrived` : "Waiting for your payment"}
          </Live>
        </div>
        <Panel className="grid gap-5">
          <Qr text={address} alt="QR code of the address to pay" />
          <FullAddress address={address} />
          <CopyButton text={address}>Copy Address</CopyButton>
        </Panel>
        {config.isTestnet && <TestMoney key={received} address={address} missing={missingOf(request)} />}
        <div className="mt-6">
          <Facts
            items={[
              ...purpose,
              ["Has to arrive", missing, Coins],
              ["Network", config.networkName, Waypoints],
              ["Memo", "Not needed", StickyNote],
              ...(isPart ? [] : [["Pay before", dayAndTime(dueAt), CalendarClock] as const]),
            ]}
          />
          <p className="border-line border-t pt-3 text-note text-ink-2">
            If your exchange takes its fee out of the amount, add the fee. More than {missing} is refused and
            stays with you.
          </p>
        </div>
      </Page>
    </Frame>
  );
}

const MOST = toUnits("5");

function TestMoney({ address, missing }: { address: string; missing: string }) {
  const queries = useQueryClient();
  const payment = useMutation({
    mutationFn: () => createBowrn().sendTestUsdc(address),
    onSuccess: () => queries.invalidateQueries(),
    onError: showFailure,
  });
  const limit = useLimit(payment.error);
  const amount = toUnits(missing) < MOST ? missing : fromUnits(MOST);
  const isBusy = payment.isPending || payment.isSuccess;
  return (
    <div className="mt-2.5 grid">
      <Button look="amber" onClick={() => payment.mutate()} disabled={isBusy} block={limit}>
        {isBusy ? <Turning /> : <Droplets aria-hidden />}
        {payment.isPending
          ? "Sending"
          : payment.isSuccess
            ? "On Its Way"
            : `Pay ${readable(amount)} Test USDC`}
      </Button>
    </div>
  );
}
