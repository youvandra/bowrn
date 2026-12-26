import type { AddressStatus } from "@bowrn/sdk";
import type { ReactNode } from "react";
import { EXCHANGE_STEPS } from "../app/screens/exchangeSteps.ts";
import { ReceiveScreen } from "../app/screens/Receive.tsx";
import receipts from "../assets/receipts.webp";
import { Box } from "../ui/Box.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";
import { SAMPLE_ADDRESS } from "./sample.ts";

export const Problem = () => (
  <section className="page band grid items-center gap-x-20 gap-y-10 md:grid-cols-[1fr_1.1fr]">
    <div className="grid gap-6">
      <h2 className="text-h2">Every Stellar address is born closed.</h2>
      <p className="max-w-[27em] text-ink-2 text-lead">
        Send USDC to a new one and the network refuses it. The usual fix is to buy XLM, send that first, and
        try again.
      </p>
    </div>
    <img
      src={receipts}
      alt="Two receipts for 20 USDC. The new address refused it. The new bowrn address received 19.75."
      width={1440}
      height={1240}
      loading="lazy"
      className="w-full rounded-card"
    />
  </section>
);

const EXPLORER = "https://stellar.expert/explorer/testnet/tx/";
const STEPS: { state: AddressStatus["state"]; title: string; text: string; proof: string; hash: string }[] = [
  {
    state: "waiting",
    title: "The Opening",
    text: "bowrn covers Stellar’s 1.5 XLM reserve. You hold no XLM and buy none.",
    proof: "See an Opening",
    hash: "895793375e90a1b7bae7be9d2625b6c52c16482bb1af36c8e0d416fbcea2241f",
  },
  {
    state: "active",
    title: "The First Deposit",
    text: "The first 0.25 USDC pays the opening fee and brings you 1.6 XLM. The address is yours for good.",
    proof: "See a First Deposit",
    hash: "ad95fc079cd2c546ebae236aef52a1f8b75d1ab676b7769de536b7c64509c9cf",
  },
  {
    state: "closed",
    title: "The Return",
    text: "No deposit in 30 days? The address closes and the reserve returns to bowrn. You owe nothing.",
    proof: "See a Return",
    hash: "a59786e00b03b40c78059e17ffd8ab2e83c7b8b74c08bd66377cddb2a3aae562",
  },
];

export const HowItWorks = () => (
  <section id="how" className="page pb-[clamp(4.5rem,3rem+6vw,8.5rem)]">
    <h2 className="mb-10 text-h2 md:mb-14">bowrn opens it for you.</h2>
    <ol className="grid gap-x-6 gap-y-12 md:grid-cols-3">
      {STEPS.map(({ state, title, text, proof, hash }) => (
        <li key={state} className="grid content-start gap-3">
          <Box state={state} className="mb-3 aspect-[5/4] w-full rounded-card" isLazy />
          <h3 className="text-title">{title}</h3>
          <p className="max-w-[26em] text-ink-2">{text}</p>
          <a
            href={EXPLORER + hash}
            className="justify-self-start py-1 font-medium underline decoration-line decoration-2 underline-offset-6 hover:decoration-ink"
          >
            {proof}
          </a>
        </li>
      ))}
    </ol>
  </section>
);

const PRICES = [
  ["You pay today", "Nothing"],
  ["You receive with it", "1.6 XLM, 1.5 of it locked as reserve"],
  ["Later deposits", "No fee"],
  ["If it closes unused", "Up to 0.25 USDC and 1 XLM left inside go to bowrn"],
] as const;

export const Price = () => (
  <section id="price" className="on-forest bg-forest text-on-forest">
    <div className="page band grid items-end gap-x-20 gap-y-12 md:grid-cols-2">
      <div>
        <h2 className="text-price">
          0.25 <span className="block text-h2">USDC, once.</span>
        </h2>
        <p className="mt-5 text-lead text-on-forest-2">Taken from the first deposit.</p>
      </div>
      <dl>
        {PRICES.map(([name, value]) => (
          <div
            key={name}
            className="grid grid-cols-[1fr_1.2fr] gap-6 border-on-forest-2/30 border-t py-4 text-body md:text-lead"
          >
            <dt className="text-on-forest-2">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  </section>
);

export const Exchange = () => (
  <section className="page band grid gap-x-20 gap-y-12 md:grid-cols-[1.2fr_1fr]">
    <div>
      <h2 className="text-h2">From your exchange, in five steps.</h2>
      <ol className="mt-10 md:mt-14">
        {EXCHANGE_STEPS.map(({ title, text }, index) => (
          <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-y-1 border-line border-t py-5">
            <span className="font-mono text-green" aria-hidden>
              {index + 1}
            </span>
            <h3 className="text-lead">{title}</h3>
            <p className="col-start-2 max-w-[32em] text-ink-2">{text}</p>
          </li>
        ))}
      </ol>
    </div>
    <Screen>
      <ReceiveScreen address={SAMPLE_ADDRESS} />
    </Screen>
  </section>
);

/** A real screen of the wallet, for looking at only. */
const Screen = ({ children }: { children: ReactNode }) => (
  <div
    inert
    className="mx-auto h-[43rem] w-full max-w-[24.5rem] self-center overflow-hidden rounded-card border border-line bg-surface px-5 shadow-plate"
  >
    {children}
  </div>
);

const CODE = `const bowrn = new Bowrn({ url, sponsor });
const account = await bowrn.open({ signer, limits });

await account.waitUntilActive();
await account.pay({ to, amount: "2.00" });`;

export const Developers = () => (
  <section id="developers" className="bg-sunken">
    <div className="page band grid items-center gap-x-20 gap-y-10 md:grid-cols-2">
      <div className="grid gap-6">
        <h2 className="text-h2">Open addresses from code.</h2>
        <p className="max-w-[27em] text-ink-2 text-lead">
          The SDK is the same wallet without the screens. It rebuilds every transaction itself and signs only
          what fits your limits.
        </p>
      </div>
      <pre className="whitespace-pre-wrap rounded-card bg-ink p-6 font-mono text-canvas text-note leading-7 md:p-9">
        {CODE}
      </pre>
    </div>
  </section>
);

const QUESTIONS = [
  [
    "Who holds my USDC?",
    "Your address does, on Stellar. bowrn covers its reserve and cannot send your USDC anywhere beyond the opening fee and the limits you agree to.",
  ],
  [
    "What if my first deposit is under 0.25 USDC?",
    "It waits in your address. Sending turns on when the total reaches 0.25.",
  ],
  [
    "Can I open an address again after it closes?",
    "Yes, the same one. A payment sent to it while it is closed is refused by the network.",
  ],
  ["Has it been audited?", "No. bowrn is a beta on the testnet, where USDC is free and worth nothing."],
] as const;

export const Questions = () => (
  <section className="page band grid gap-x-20 gap-y-8 md:grid-cols-[1fr_1.4fr]">
    <h2 className="text-h2">Fair questions</h2>
    <div className="border-line border-b">
      {QUESTIONS.map(([question, answer]) => (
        <details key={question} className="group border-line border-t">
          <summary className="flex items-center justify-between gap-6 py-5 text-lead marker:content-none">
            {question}
            <span aria-hidden className="text-title group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="max-w-[34em] pb-6 text-ink-2">{answer}</p>
        </details>
      ))}
    </div>
  </section>
);

export const Closing = () => (
  <footer className="on-forest bg-forest text-on-forest">
    <div className="page grid justify-items-start gap-8 pt-[clamp(4.5rem,3rem+6vw,8.5rem)] pb-8">
      <h2 className="text-h1">Yours is open.</h2>
      <ButtonLink to="/app" look="amber">
        Try It on Testnet
      </ButtonLink>
      <div className="mt-16 flex w-full items-center justify-between border-on-forest-2/30 border-t pt-6">
        <Logo />
        <p className="text-note text-on-forest-2">© 2026 · Built on Stellar</p>
      </div>
    </div>
  </footer>
);
