import type { ReactNode } from "react";
import { Link } from "react-router";
import { ButtonLink } from "../ui/Button.tsx";
import { Facts } from "../ui/Facts.tsx";
import { config } from "../wallet/config.ts";
import { LiveProgram } from "./LiveProgram.tsx";
import { Site } from "./Site.tsx";

const Section = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="grid gap-x-20 gap-y-6 border-line border-t py-12 md:grid-cols-[1fr_1.4fr] md:py-16">
    <div className="grid content-start gap-4">
      <h2 className="text-title">{title}</h2>
      <p className="max-w-[27em] text-ink-2">{text}</p>
    </div>
    <div>{children}</div>
  </section>
);

export const DevelopersPage = () => (
  <Site title="Developers">
    <div className="mb-10 grid items-end gap-x-16 gap-y-6 md:mb-14 md:grid-cols-[1.5fr_1fr]">
      <h1 className="text-h1">Open a USDC address from code.</h1>
      <div className="grid justify-items-start gap-6">
        <p className="text-ink-2 text-lead">
          For agents, payouts and apps on Stellar. The address accepts USDC before anyone has sent it XLM.
        </p>
        <ButtonLink to="/docs/quickstart">Read the Quickstart</ButtonLink>
      </div>
    </div>
    {config.isTestnet && <LiveProgram />}
    <div className="mt-16 border-line border-b">
      <Section
        title="What gets signed"
        text="Nine transactions, built by the SDK on your side. The ledger enforces when each one works."
      >
        <Facts
          items={[
            ["The opening", "Takes nothing"],
            ["The opening fee, once 0.25 USDC is there", "0.25 USDC, and brings 1.6 XLM"],
            ["The pause, after 30 unused days", "Takes nothing"],
            ["The closing, a day after a pause", "Up to 0.25 USDC and 1 XLM"],
            ["Anything, after the first deposit", "No longer works"],
          ]}
        />
      </Section>
      <Section
        title="When things break"
        text="The part that takes the work. Every line here is a test that runs on each change."
      >
        <Facts
          items={[
            ["An answer gets lost after paying", "The same payment is checked, never a second one"],
            ["Your program dies while opening", "It finds the same address on its next run"],
            ["The service asks for a higher fee", "Refused before a signature"],
            ["The service names another sponsor", "Refused before a signature"],
            ["20 equal requests at once", "One address opens"],
            ["The service is killed mid-transaction", "It settles what the ledger shows"],
            ["bowrn is down", "Active addresses keep paying"],
          ]}
        />
      </Section>
      <Section
        title="What it costs you"
        text="Without bowrn, 1,000 waiting users lock 1,500 XLM of yours until each of them shows up, if they do."
      >
        <Facts
          items={[
            ["You lock", "Nothing"],
            ["Your user pays", "0.25 USDC, from the first deposit"],
            ["Nobody shows up", "The address closes and the reserve returns to bowrn"],
          ]}
        />
      </Section>
      <Section title="Where it stands" text="A beta on Stellar’s test network.">
        <Facts
          items={[
            ["Testnet", "Open to everyone, without a key"],
            ["Mainnet", "Not open for the SDK yet"],
            ["Audit", "None from outside"],
            ["Language", "TypeScript, or the HTTP API"],
          ]}
        />
      </Section>
    </div>
    <p className="mt-10 text-ink-2">
      Building with an agent? Give it{" "}
      <a href="/llms.txt" className="font-medium text-ink underline underline-offset-4">
        llms.txt
      </a>
      , or start with the{" "}
      <Link to="/docs/errors" className="font-medium text-ink underline underline-offset-4">
        errors
      </Link>
      .
    </p>
  </Site>
);
