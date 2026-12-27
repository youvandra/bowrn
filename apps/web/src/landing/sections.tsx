import guide from "virtual:guide";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, FileText, LockOpen, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ReceiveScreen } from "../app/screens/Receive.tsx";
import { shortAddress } from "../app/text.ts";
import { SiteFooter } from "../site/Site.tsx";
import { Answers, FIRST_QUESTIONS } from "../ui/Answers.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { CopyButton } from "../ui/CopyButton.tsx";
import { Withdrawal } from "../ui/Withdrawal.tsx";
import { SAMPLE_ADDRESS } from "./sample.ts";

export const Exchange = () => (
  <section className="page band grid items-center gap-x-20 gap-y-12 md:grid-cols-[1.1fr_1fr]">
    <div>
      <h2 className="mb-8 text-h2 md:mb-12">Three choices at your exchange.</h2>
      <Withdrawal />
    </div>
    <Screen>
      <ReceiveScreen address={SAMPLE_ADDRESS} network="Stellar" hasBridge={false} canShare={false} />
    </Screen>
  </section>
);

/** A real screen of the wallet, for looking at only. */
const Screen = ({ children }: { children: ReactNode }) => (
  <div
    inert
    className="mx-auto w-full max-w-[24.5rem] overflow-hidden rounded-card border border-line bg-surface px-5 pt-3 shadow-plate"
  >
    {children}
  </div>
);

export const Agents = () => (
  <section id="developers" className="bg-sunken">
    <div className="page band grid items-center gap-x-20 gap-y-10 md:grid-cols-2">
      <div className="grid gap-6">
        <h2 className="text-h2">Your agent can open one too.</h2>
        <p className="max-w-[25em] text-ink-2 text-lead">
          One prompt holds the whole documentation. Paste it, and the agent has its own USDC address.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <CopyButton text={guide.source}>Copy Prompt</CopyButton>
          <ButtonLink to="/docs" look="quiet">
            Docs
            <ArrowRight aria-hidden />
          </ButtonLink>
        </div>
      </div>
      <Errand />
    </div>
  </section>
);

const DEEDS: [icon: LucideIcon, name: string, value: string][] = [
  [LockOpen, "Opened", shortAddress(SAMPLE_ADDRESS)],
  [ArrowDownLeft, "Received", "5.00 USDC"],
  [ArrowUpRight, "Paid", "1.00 USDC"],
];

/** What the prompt leads to: the three steps of its first program. */
const Errand = () => (
  <div className="grid gap-5 rounded-card bg-ink p-5 text-canvas md:p-8">
    <div className="grid gap-3 justify-self-end rounded-card bg-forest px-5 py-4">
      <span className="flex items-center gap-2.5 font-mono text-note text-on-forest-2">
        <FileText className="size-4 text-amber" aria-hidden />
        bowrn.md
      </span>
      Get yourself a USDC address.
    </div>
    <ul>
      {DEEDS.map(([Icon, name, value]) => (
        <li key={name} className="flex min-h-14 items-center gap-3.5 border-on-forest-2/20 border-t">
          <Icon className="size-5 text-amber" aria-hidden />
          <span className="flex-1">{name}</span>
          <span className="font-mono text-note text-on-forest-2">{value}</span>
        </li>
      ))}
    </ul>
  </div>
);

export const Questions = () => (
  <section className="page band grid gap-x-20 gap-y-8 md:grid-cols-[1fr_1.4fr]">
    <h2 className="text-h2">Fair questions</h2>
    <div className="grid justify-items-start gap-6">
      <div className="w-full">
        <Answers items={FIRST_QUESTIONS} />
      </div>
      <ButtonLink to="/docs#help" look="quiet" size="small">
        More Help
        <ArrowRight aria-hidden />
      </ButtonLink>
    </div>
  </section>
);

export const Closing = () => (
  <footer className="on-forest bg-forest text-on-forest">
    <div className="page grid justify-items-start gap-8 pt-[clamp(4.5rem,3rem+6vw,8.5rem)] pb-16">
      <h2 className="text-h1">Yours is open.</h2>
      <ButtonLink to="/app" look="amber">
        Try It
        <ArrowRight aria-hidden />
      </ButtonLink>
    </div>
    <SiteFooter />
  </footer>
);
