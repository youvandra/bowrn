import { BowrnError } from "@bowrn/sdk";
import { ArrowRight, CloudOff, KeyRound, RotateCw, ShieldCheck } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { explain } from "../../wallet/explain.ts";
import { Page } from "../Frame.tsx";

const LATE_MS = 200;
let onScreen = 0;
let since = 0;

/** One wait goes through several places while the wallet starts. The later ones go on where the first one was. */
function useWait() {
  const shape = useRef<HTMLDivElement>(null);
  // Counted when it is put on the page, which can be a while after it was rendered.
  useLayoutEffect(() => {
    const now = performance.now();
    if (onScreen === 0) since = now;
    shape.current?.style.setProperty("animation-delay", `${LATE_MS - (now - since)}ms`);
  }, []);
  // The one before it leaves after this one has come, so the count never reaches zero in between.
  useEffect(() => {
    onScreen++;
    return () => {
      onScreen--;
    };
  }, []);
  return shape;
}

/** The shape of the page that is coming, so nothing jumps when it arrives. */
export const Loading = () => (
  <div role="status" ref={useWait()} className="appear-late pt-4 md:pt-8">
    <h1 className="sr-only">Loading your wallet</h1>
    <div className="waiting-shape h-15 w-52" />
    <div className="waiting-shape mt-5 h-5 w-64 max-w-full" />
    <div className="mt-7 grid grid-cols-2 gap-2.5">
      <div className="waiting-shape h-13" />
      <div className="waiting-shape h-13" />
    </div>
    <div className="mt-10 grid gap-4">
      {["first", "second", "third"].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <div className="waiting-shape size-10 rounded-full" />
          <div className="waiting-shape h-5 flex-1" />
          <div className="waiting-shape h-5 w-20" />
        </div>
      ))}
    </div>
  </div>
);

interface TroubleProps {
  error: unknown;
  isBusy: boolean;
  onRetry: () => unknown;
  onSignOut: () => void;
}

/** Nothing could be read yet. A balance that is not known is never shown as zero. */
export function Trouble({ error, isBusy, onRetry, onSignOut }: TroubleProps) {
  const { title, text } = explain(error);
  const isSignedOut = error instanceof BowrnError && error.code === "signed_out";
  return (
    <Page title="Your wallet can’t load right now">
      <Notice icon={isSignedOut ? KeyRound : CloudOff} title={title}>
        {text}
      </Notice>
      <p className="mt-5 flex items-center gap-3 text-ink-2">
        <ShieldCheck className="size-5 shrink-0 text-green" aria-hidden />
        Your USDC is on Stellar and is not affected.
      </p>
      <div className="mt-8 grid">
        {isSignedOut ? (
          <Button onClick={onSignOut}>
            Sign In Again
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button onClick={() => void onRetry()} disabled={isBusy}>
            {isBusy ? <Turning /> : <RotateCw aria-hidden />}
            {isBusy ? "Trying" : "Try Again"}
          </Button>
        )}
      </div>
    </Page>
  );
}
