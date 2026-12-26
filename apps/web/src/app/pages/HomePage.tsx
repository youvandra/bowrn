import type { AddressStatus } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert } from "../../ui/Alert.tsx";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { config } from "../../wallet/config.ts";
import { explain } from "../../wallet/explain.ts";
import { savedPayment } from "../../wallet/payment.ts";
import { statusKey, useBowrn, useHistory, useTerms } from "../../wallet/wallet.ts";
import { ActivityList } from "../screens/Activity.tsx";
import { HomeScreen } from "../screens/Home.tsx";
import { readable } from "../text.ts";

const RECENT = 4;

export function HomePage({ status }: { status: AddressStatus }) {
  const { data: transfers = [] } = useHistory(status.address);
  const { data: terms } = useTerms();
  const left = toUnits(terms?.fee ?? "0.25") - toUnits(status.usdc);
  return (
    <HomeScreen
      status={status}
      feeLeft={fromUnits(left > 0n ? left : 0n)}
      notice={<Unanswered address={status.address} />}
      trial={config.isTestnet && status.state === "waiting" && <TestMoney address={status.address} />}
      activity={
        <ActivityList events={status.events} transfers={transfers} explorer={config.explorer} most={RECENT} />
      }
    />
  );
}

function Unanswered({ address }: { address: string }) {
  const saved = savedPayment(address);
  if (!saved) return null;
  return (
    <div className="mb-6 grid gap-3 rounded-control bg-sunken p-4">
      <p>Your payment of {readable(saved.amount)} USDC has no answer yet.</p>
      <ButtonLink to="/app/send/result" size="small">
        Check It
      </ButtonLink>
    </div>
  );
}

function TestMoney({ address }: { address: string }) {
  const bowrn = useBowrn();
  const client = useQueryClient();
  const payment = useMutation({
    mutationFn: () => bowrn.sendTestUsdc(address),
    onSuccess: () => client.invalidateQueries({ queryKey: statusKey(address) }),
  });
  return (
    <div className="mt-6 grid gap-3 rounded-control bg-sunken p-4">
      <p>
        {payment.isSuccess
          ? "Sent. It arrives in a few seconds."
          : "On the testnet, bowrn can send you 5 USDC to try."}
      </p>
      <Alert>{payment.error ? explain(payment.error) : undefined}</Alert>
      {!payment.isSuccess && (
        <Button size="small" look="amber" onClick={() => payment.mutate()} disabled={payment.isPending}>
          {payment.isPending ? "Sending…" : "Send Test USDC"}
        </Button>
      )}
    </div>
  );
}
