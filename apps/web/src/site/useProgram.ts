import { type Account, type AddressStatus, Bowrn, type Limits, type TestPayment } from "@bowrn/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { useEffect, useRef, useState } from "react";
import { config } from "../wallet/config.ts";
import { showFailure } from "../wallet/failure.ts";

export type Step = "open" | "deposit" | "pay";
const STEPS = ["open", "deposit", "pay"] as const;

const REFRESH_MS = 3_000;
const LIMITS: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 30 * 86_400,
};

interface Progress {
  done: { step: Step; hash: string }[];
  status?: AddressStatus;
  error?: unknown;
  isBusy: boolean;
}
const START: Progress = { done: [], isBusy: false };

/** Runs the program from the page with the real SDK, one step at a time. Its key is gone with the page. */
export function useProgram() {
  const [progress, setProgress] = useState(START);
  const account = useRef<Account>(undefined);
  const deposit = useRef<TestPayment>(undefined);

  const steps: Record<Step, () => Promise<string>> = {
    open: async () => {
      const key = Keypair.random();
      const signer = { address: key.publicKey(), sign: async (hash: Uint8Array) => key.sign(hash) };
      account.current = await new Bowrn({ url: config.api, sponsor: config.sponsor }).open({
        signer,
        limits: LIMITS,
      });
      return hashOf(await account.current.status(), "address.opened");
    },
    deposit: async () => {
      const { address } = present(account.current);
      deposit.current = await new Bowrn({ url: config.api, sponsor: config.sponsor }).sendTestUsdc(address);
      await present(account.current).waitUntilActive({ timeoutMs: 60_000 });
      return deposit.current.hash;
    },
    pay: async () => {
      const { from } = present(deposit.current);
      const { status, hash } = await present(account.current).pay({ to: from, amount: "1.00" });
      if (status !== "confirmed") throw new Error(`The payment is ${status}.`);
      return hash;
    },
  };

  // The service reads the ledger every few seconds, so a balance follows its payment a little later.
  const address = progress.status?.address;
  useEffect(() => {
    if (!address) return;
    const timer = setInterval(async () => {
      const status = await account.current?.status().catch(() => undefined);
      if (status)
        setProgress((before) => (before.status?.address === address ? { ...before, status } : before));
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [address]);

  const next = STEPS[progress.done.length];
  const run = async () => {
    if (!next) return setProgress(START);
    setProgress(({ error: _, ...before }) => ({ ...before, isBusy: true }));
    try {
      const hash = await steps[next]();
      const status = await present(account.current).status();
      setProgress(({ done }) => ({ done: [...done, { step: next, hash }], status, isBusy: false }));
    } catch (error) {
      setProgress((before) => ({ ...before, isBusy: false, error }));
      showFailure(error);
    }
  };
  return { ...progress, next, run };
}

const hashOf = ({ events }: AddressStatus, kind: AddressStatus["events"][number]["kind"]) =>
  events.find((event) => event.kind === kind)?.hash ?? "";

function present<T>(value: T | undefined): T {
  if (value === undefined) throw new Error("This step came before its turn.");
  return value;
}
