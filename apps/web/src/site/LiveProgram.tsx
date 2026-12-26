import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { readable, shortAddress, xlmOf } from "../app/text.ts";
import { Alert } from "../ui/Alert.tsx";
import { Box } from "../ui/Box.tsx";
import { Button } from "../ui/Button.tsx";
import { config } from "../wallet/config.ts";
import { type Step, useProgram } from "./useProgram.ts";

/** The lines of each step, as in the quickstart. */
const LINES: Record<Step, string> = {
  open: "const account = await bowrn.open({ signer, limits });",
  deposit: `const deposit = await bowrn.sendTestUsdc(account.address);
await account.waitUntilActive();`,
  pay: `await account.pay({ to: deposit.from, amount: "1.00" });`,
};
const ACTIONS: Record<Step, string> = {
  open: "Open an Address",
  deposit: "Send It 5 Test USDC",
  pay: "Pay 1 USDC Back",
};
const RESULTS: Record<Step, string> = {
  open: "Opened with 0 XLM",
  deposit: "First deposit arrived",
  pay: "Payment confirmed",
};

/** The real SDK against the real testnet, in this page. */
export function LiveProgram() {
  const { done, status, error, isBusy, next, run } = useProgram();
  const isDone = (step: Step) => done.some((each) => each.step === step);
  return (
    <div className="grid overflow-hidden rounded-card border border-line bg-surface md:grid-cols-[1.15fr_1fr]">
      <div className="on-forest flex min-w-0 flex-col justify-between gap-10 bg-ink p-6 text-canvas md:p-9">
        <ol className="grid gap-6 font-mono text-note leading-7">
          {Object.entries(LINES).map(([step, code]) => (
            <li
              key={step}
              aria-current={step === next ? "step" : undefined}
              className={`whitespace-pre-wrap break-words border-l-2 pl-4 ${step === next ? "border-amber" : isDone(step as Step) ? "border-green text-on-forest-2" : "border-transparent text-on-forest-2"}`}
            >
              {code}
            </li>
          ))}
        </ol>
        <div className="grid justify-items-start gap-3">
          <Button look="amber" onClick={() => void run()} disabled={isBusy}>
            {isBusy && (
              <LoaderCircle className="mr-2 size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            )}
            {isBusy ? "Running on the testnet" : next ? ACTIONS[next] : "Start Again"}
          </Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-col">
        <Box state={status?.state ?? "closed"} className="aspect-[5/3] w-full" />
        <div aria-live="polite" className="grid gap-4 p-6">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span className="font-mono">{status ? shortAddress(status.address) : "No address yet"}</span>
            <span className="tabular-nums">
              {status && `${readable(status.usdc)} USDC, ${xlmOf(status.xlm)}`}
            </span>
          </p>
          <Alert>{error}</Alert>
          <ul>
            {done.map(({ step, hash }) => (
              <li key={step} className="border-line border-t">
                <a
                  href={config.explorer + hash}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-12 items-center justify-between gap-4 hover:text-green"
                >
                  {RESULTS[step]}
                  <ArrowUpRight className="size-5 text-ink-2" aria-label="opens a new tab" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
