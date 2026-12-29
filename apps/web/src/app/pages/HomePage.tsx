import type { AddressStatus } from "@bowrn/sdk";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Droplets, HandCoins, Hourglass, KeyRound } from "lucide-react";
import { useSignedIn } from "../../session/session.ts";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { RowLink, Rows } from "../../ui/Row.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { config } from "../../wallet/config.ts";
import { showFailure, useLimit } from "../../wallet/failure.ts";
import { savedPayment } from "../../wallet/payment.ts";
import { useRequests } from "../../wallet/requests.ts";
import { statusKey, useBowrn, useHistory, useTerms } from "../../wallet/wallet.ts";
import { ActivityList, countOf, MissingPayments } from "../screens/Activity.tsx";
import { HomeScreen } from "../screens/Home.tsx";
import { readable } from "../text.ts";

const RECENT = 4;

export function HomePage({ status }: { status: AddressStatus }) {
  const { address, events, state } = status;
  const { data: transfers = [], isError } = useHistory(address);
  const { data: terms } = useTerms();
  const { isKeyUnsaved } = useSignedIn();
  return (
    <HomeScreen
      status={status}
      fee={terms?.fee ?? "0.25"}
      notice={<Unanswered address={address} />}
      trial={config.isTestnet && state === "waiting" && <TestMoney address={address} />}
      requests={state === "active" && <Requests />}
      reminder={state === "active" && isKeyUnsaved && <SaveKey />}
      activity={
        <>
          {isError && <MissingPayments />}
          <ActivityList events={events} transfers={transfers} explorer={config.explorer} most={RECENT} />
        </>
      }
      hasMore={countOf(events, transfers) > RECENT}
    />
  );
}

function Requests() {
  const { data = [] } = useRequests();
  const open = data.filter(({ state }) => state === "open").length;
  return (
    <Rows className="mt-6">
      <RowLink icon={HandCoins} to="/app/requests" hint={open ? `${open} open` : "An exact amount"}>
        Request
      </RowLink>
    </Rows>
  );
}

function Unanswered({ address }: { address: string }) {
  const saved = savedPayment(address);
  if (!saved) return null;
  return (
    <Notice
      icon={Hourglass}
      title={`Your payment of ${readable(saved.amount)} USDC has no answer yet`}
      className="mb-6"
      action={
        <ButtonLink to="/app/send/result" size="small">
          Check
        </ButtonLink>
      }
    />
  );
}

/** The likeliest way to lose an address, said once there is something to lose. */
const SaveKey = () => (
  <Notice
    icon={KeyRound}
    title="Save your key"
    className="mt-6"
    action={
      <ButtonLink to="settings/key" size="small">
        Export Key
      </ButtonLink>
    }
  >
    This browser has the only copy. If it is cleared, your address is lost.
  </Notice>
);

function TestMoney({ address }: { address: string }) {
  const bowrn = useBowrn();
  const client = useQueryClient();
  const payment = useMutation({
    mutationFn: () => bowrn.sendTestUsdc(address),
    onSuccess: () => client.invalidateQueries({ queryKey: statusKey(address) }),
    onError: showFailure,
  });
  const limit = useLimit(payment.error);
  const isBusy = payment.isPending || payment.isSuccess;
  return (
    <div className="mt-2.5 grid">
      <Button look="amber" onClick={() => payment.mutate()} disabled={isBusy} block={limit}>
        {isBusy ? <Turning /> : <Droplets aria-hidden />}
        {payment.isPending ? "Sending" : payment.isSuccess ? "On Its Way" : "Get 5 Test USDC"}
      </Button>
    </div>
  );
}
