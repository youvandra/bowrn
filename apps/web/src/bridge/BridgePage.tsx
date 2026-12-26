import type { AddressStatus } from "@bowrn/sdk";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Blocks,
  CircleOff,
  Coins,
  Hourglass,
  PenLine,
  PlugZap,
  Wallet,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Page } from "../app/Frame.tsx";
import { readable, shortAddress } from "../app/text.ts";
import { useSignedIn } from "../session/session.ts";
import { type Block, Button, ButtonLink } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { type Fact, Facts } from "../ui/Facts.tsx";
import { Field } from "../ui/Field.tsx";
import { Notice } from "../ui/Notice.tsx";
import { type Step, Steps } from "../ui/Steps.tsx";
import { Turning } from "../ui/Turning.tsx";
import { toast } from "../ui/toast.ts";
import { config } from "../wallet/config.ts";
import { useTerms } from "../wallet/wallet.ts";
import { problemOfTransfer, textOf, unitsOf } from "./amount.ts";
import {
  follow,
  readReady,
  type SavedArrival,
  saveArrival,
  savedArrival,
  useArrival,
  useReady,
} from "./arrival.ts";
import { BaseFailure, type BaseWallet, connect, feeLimitOf, type Problem } from "./base.ts";
import { useChosenWallet, useWallets } from "./wallets.ts";

const TITLE = "From Base";
const BASESCAN = "https://sepolia.basescan.org/tx/";
const BALANCE_MS = 10_000;
const SLOW_MS = 90_000;

const STEPS: Step[] = [
  { icon: Coins, name: "Approve the amount in your wallet" },
  { icon: ArrowUpRight, name: "Confirm the transfer in your wallet" },
  { icon: PenLine, name: "Circle signs it" },
  { icon: ArrowRight, name: "It arrives on Stellar" },
];

const PROBLEMS: Record<Problem, { title: string; text?: string }> = {
  cancelled: { title: "Cancelled in your wallet", text: "No USDC left Base." },
  no_gas: {
    title: "You need a little ETH on Base Sepolia",
    text: "It pays the network fee there. Test ETH is free at a faucet.",
  },
  reverted: { title: "Base refused the transfer", text: "Your USDC is still there." },
  wallet: {
    title: "Your wallet didn’t finish this",
    text: "Look at its activity before you try again.",
  },
};
const NOT_READY: Block = {
  icon: CircleOff,
  label: "Not available right now",
  title: "bowrn can’t finish transfers right now",
  text: "This button turns on by itself when it can. Your USDC stays on Base until then.",
};

const showProblem = (error: unknown) => {
  const { title, text } =
    error instanceof BaseFailure
      ? PROBLEMS[error.problem]
      : { title: NOT_READY.title, text: "No USDC left Base." };
  toast.show({ tone: "problem", title, text });
};

/** Brings USDC from Base with a wallet in this browser. bowrn finishes the transfer on Stellar and pays for that. */
export function BridgePage({ status }: { status: AddressStatus }) {
  const { address, state } = status;
  const { headers } = useSignedIn();
  const client = useQueryClient();
  const [saved, setSaved] = useState(() => savedArrival(address));
  const [base, setBase] = useState<BaseWallet>();
  const [step, setStep] = useState(0);
  const keep = (next: SavedArrival | undefined) => {
    saveArrival(address, next);
    setSaved(next);
  };

  const transfer = useMutation({
    mutationFn: async ({ wallet, amount }: { wallet: BaseWallet; amount: bigint }) => {
      setStep(0);
      // Asked again at the last moment: after this the USDC is on its way and somebody has to finish it.
      if (!(await readReady())) throw new Error("bowrn is not ready");
      const hash = await wallet.send(address, amount, () => setStep(1));
      const left = { hash, amount: textOf(amount) };
      keep(left);
      // Told at once, also when this page was left in the meantime.
      void follow(address, hash, headers).catch(() => undefined);
      const confirmed = await wallet.confirm(hash).catch((error) => {
        // Only a clear no ends it. While nobody knows, bowrn goes on looking for it.
        if (error instanceof BaseFailure && error.problem !== "wallet") throw error;
        return hash;
      });
      if (confirmed !== hash) keep({ ...left, hash: confirmed });
    },
    onError: (error) => {
      keep(undefined);
      showProblem(error);
    },
  });
  const arrival = useArrival(address, saved, headers);
  const { data } = arrival;
  // Between the wallet's yes and the hash, only this page knows about the transfer.
  useLeaveWarning(transfer.isPending && !saved);
  const isOver = data?.state === "arrived" || data?.state === "refused";
  useEffect(() => {
    if (!isOver) return;
    // Shown until this page is left, and forgotten after that.
    saveArrival(address, undefined);
    void client.invalidateQueries({ queryKey: ["status"] });
    void client.invalidateQueries({ queryKey: ["history"] });
  }, [isOver, address, client]);

  if (saved && data?.state === "arrived")
    return <Arrived saved={saved} amount={data.amount} hash={data.hash} />;
  if (saved && data?.state === "refused") return <Refused saved={saved} onAgain={() => keep(undefined)} />;
  if (saved)
    return (
      <Progress
        saved={saved}
        step={data?.state === "landing" ? 3 : 2}
        isKnown={data !== undefined}
        isLost={arrival.isError}
      />
    );
  if (transfer.isPending) return <Progress step={step} />;
  if (!base) return <Connect onConnected={setBase} />;
  return (
    <Amount
      wallet={base}
      isFirst={state === "waiting"}
      onSend={(amount) => transfer.mutate({ wallet: base, amount })}
      onOther={() => setBase(undefined)}
    />
  );
}

function useLeaveWarning(isNeeded: boolean) {
  useEffect(() => {
    if (!isNeeded) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [isNeeded]);
}

const NO_WALLET: Block = {
  icon: Wallet,
  label: "Connect",
  title: "No Ethereum wallet in this browser",
  text: "Add one, such as MetaMask, and reload the page.",
};

const Logo = ({ icon }: { icon: string | undefined }) =>
  icon ? (
    <img src={icon} alt="" className="size-7 shrink-0 rounded-plate" />
  ) : (
    <Wallet className="size-5 shrink-0 text-ink-2" aria-hidden />
  );

/** One button that stays the same, whatever wallets there are. */
function Connect({ onConnected }: { onConnected: (wallet: BaseWallet) => void }) {
  const wallets = useWallets();
  const [chosen, choose] = useChosenWallet(wallets);
  const connecting = useMutation({ mutationFn: connect, onSuccess: onConnected, onError: showProblem });
  return (
    <Page
      title={TITLE}
      back="/app/receive"
      foot={
        chosen ? (
          <Button disabled={connecting.isPending} onClick={() => connecting.mutate(chosen.provider)}>
            {connecting.isPending ? <Turning /> : <PlugZap aria-hidden />}
            {connecting.isPending ? "Answer in your wallet" : "Connect"}
          </Button>
        ) : (
          <Button block={NO_WALLET} />
        )
      }
    >
      <p className="mb-6 text-ink-2">
        Bring test USDC from Base Sepolia to your bowrn address. You need no XLM, and a little test ETH.
      </p>
      {chosen ? (
        <Choice
          label="Wallet"
          options={wallets.map(({ name, icon }) => ({ value: name, name, picture: <Logo icon={icon} /> }))}
          value={chosen.name}
          onChange={choose}
        />
      ) : (
        <Notice icon={Wallet} title="No Ethereum wallet in this browser">
          Add one, such as MetaMask, to this browser and reload the page. Your bowrn address stays the same.
        </Notice>
      )}
      <div className="mt-6">
        <Facts
          items={[
            ["From", "Base Sepolia", Blocks],
            ["Usually takes", "Under a minute", Hourglass],
          ]}
        />
      </div>
    </Page>
  );
}

interface AmountProps {
  wallet: BaseWallet;
  isFirst: boolean;
  onSend: (amount: bigint) => void;
  onOther: () => void;
}

function Amount({ wallet, isFirst, onSend, onOther }: AmountProps) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const ready = useReady();
  const terms = useTerms();
  const { data: available, isError } = useQuery({
    queryKey: ["base", wallet.address],
    queryFn: wallet.usdc,
    refetchInterval: BALANCE_MS,
  });
  const units = unitsOf(typed);
  const isReady = ready.data === true && available !== undefined;
  const facts: Fact[] = [
    [
      "From",
      <span key="from" className="font-mono">
        {shortAddress(wallet.address)}
      </span>,
      Wallet,
    ],
    ...(units ? [["Circle’s fee", `Up to ${readable(textOf(feeLimitOf(units)))} USDC`, Coins] as const] : []),
    ...(isFirst && terms.data
      ? [["Opening fee, once", `${readable(terms.data.fee)} USDC`, Coins] as const]
      : []),
  ];
  return (
    <form
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (available === undefined) return;
        const problem = problemOfTransfer(typed, available);
        setError(problem);
        if (!problem && units) onSend(units);
      }}
    >
      <Page
        title={TITLE}
        back="/app/receive"
        foot={
          <>
            {ready.data === false || ready.isError ? (
              <Button block={NOT_READY} />
            ) : (
              <Button type="submit" disabled={!isReady}>
                Bring USDC
                <ArrowRight aria-hidden />
              </Button>
            )}
            <Button look="quiet" onClick={onOther}>
              Use Another Wallet
            </Button>
          </>
        }
      >
        <Field
          label="Amount in USDC"
          hint={
            available === undefined
              ? isError
                ? "Your wallet didn’t say how much is there"
                : "Reading your balance on Base"
              : `${readable(textOf(available))} available on Base`
          }
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={typed}
          error={error}
          onChange={({ target }) => {
            setTyped(target.value);
            setError(undefined);
          }}
          beside={
            <Button look="quiet" disabled={!available} onClick={() => setTyped(textOf(available ?? 0n))}>
              Max
            </Button>
          }
        />
        <div className="mt-6">
          <Facts items={facts} />
        </div>
        <p className="mt-6 text-note text-ink-2">
          Your wallet asks twice: once for the amount, and once for the transfer.
        </p>
      </Page>
    </form>
  );
}

function Progress({
  saved,
  step,
  isKnown = false,
  isLost = false,
}: {
  saved?: SavedArrival;
  step: number;
  isKnown?: boolean;
  isLost?: boolean;
}) {
  const [isSlow, setSlow] = useState(false);
  const hash = saved?.hash;
  useEffect(() => {
    if (!hash) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [hash]);
  return (
    <Page
      title={saved ? `Bringing ${readable(saved.amount)} USDC` : "Bringing your USDC"}
      {...(isKnown && { back: "/app" })}
    >
      <Steps steps={STEPS} current={step} />
      {saved && (
        <div className="mt-6">
          <Facts items={[["Left Base", <Receipt key="base" at={BASESCAN} hash={saved.hash} />]]} />
          {isKnown && (
            <p className="mt-6 text-note text-ink-2">You can close this page. bowrn finishes the transfer.</p>
          )}
        </div>
      )}
      {isLost ? (
        <Notice icon={CircleOff} title="bowrn isn’t answering" className="mt-6">
          Your USDC is safe with Circle’s contracts. Keep this page open, and it goes on by itself.
        </Notice>
      ) : (
        isSlow && (
          <Notice icon={Hourglass} title="Slower than usual" className="mt-6">
            Circle can take about 20 minutes when it is busy.
          </Notice>
        )
      )}
    </Page>
  );
}

const Arrived = ({
  saved,
  amount,
  hash,
}: {
  saved: SavedArrival;
  amount?: string | undefined;
  hash?: string | undefined;
}) => (
  <Page
    title={`${readable(amount ?? saved.amount)} USDC arrived`}
    foot={<ButtonLink to="/app">Done</ButtonLink>}
  >
    <p role="status" className="mb-6 text-ink-2">
      It is final on Stellar, and yours.
    </p>
    <Facts
      items={[
        ["Left Base", <Receipt key="base" at={BASESCAN} hash={saved.hash} />],
        ...(hash
          ? [["Arrived on Stellar", <Receipt key="stellar" at={config.explorer} hash={hash} />] as const]
          : []),
      ]}
    />
  </Page>
);

const Refused = ({ saved, onAgain }: { saved: SavedArrival; onAgain: () => void }) => (
  <Page title="bowrn can’t finish this" foot={<Button onClick={onAgain}>Start Again</Button>}>
    <p role="status" className="mb-6 text-ink-2">
      This transfer isn’t for a bowrn address, or it is smaller than 1 USDC.
    </p>
    <Facts items={[["Left Base", <Receipt key="base" at={BASESCAN} hash={saved.hash} />]]} />
  </Page>
);

const Receipt = ({ at, hash }: { at: string; hash: string }) => (
  <a
    href={at + hash}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-1 font-mono underline underline-offset-4"
  >
    {`${hash.slice(0, 8)}…${hash.slice(-4)}`}
    <ArrowUpRight className="size-4" aria-label="opens a new tab" />
  </a>
);
