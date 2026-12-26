import { ButtonLink } from "../../ui/Button.tsx";
import { Page } from "../Shell.tsx";
import { EXCHANGE_STEPS } from "./exchangeSteps.ts";

export const ExchangeScreen = () => (
  <Page
    title="Deposit from an Exchange"
    back="/app"
    foot={<ButtonLink to="/app/receive">Show My Address</ButtonLink>}
  >
    <ol className="border-line border-b">
      {EXCHANGE_STEPS.map(({ title, text }, index) => (
        <li key={title} className="grid grid-cols-[2rem_1fr] border-line border-t py-3.5">
          <span className="font-mono text-green" aria-hidden>
            {index + 1}
          </span>
          <h2 className="font-medium">{title}</h2>
          <p className="col-start-2 text-ink-2">{text}</p>
        </li>
      ))}
    </ol>
  </Page>
);
