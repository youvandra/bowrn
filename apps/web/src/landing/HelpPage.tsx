import { ButtonLink } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";

const ANSWERS = [
  [
    "I lost access to my email",
    "Recover your email account first: your sign-in is your email. If you exported your key, import it into another Stellar wallet. bowrn cannot see or reset it.",
  ],
  [
    "My deposit has not arrived",
    "Check three things at your exchange: the network was Stellar, the address matches group by group, and the withdrawal has left. An exchange can hold a withdrawal to a new address for a day or more.",
  ],
  ["I sent less than 0.25 USDC", "It waits in your address. Sending turns on when the total reaches 0.25."],
  [
    "My address is paused",
    "No deposit came in 30 days. Restore it from your wallet, and it accepts deposits again.",
  ],
  [
    "My address is closed",
    "You owe nothing, and you can open the same address again. The network refused payments sent while it was closed, so ask your exchange about them.",
  ],
  [
    "A payment has no answer yet",
    "Open your wallet and choose Check It. The same payment is checked, so it cannot leave twice.",
  ],
  ["Someone asks for my key or code", "It is a thief. bowrn never asks for either."],
] as const;

export const HelpPage = () => (
  <main className="page grid max-w-[44rem] gap-8 py-8 md:py-12">
    <Logo />
    <h1 className="text-h2">Help</h1>
    <dl className="border-line border-b">
      {ANSWERS.map(([problem, answer]) => (
        <div key={problem} className="grid gap-1.5 border-line border-t py-5">
          <dt className="text-lead">{problem}</dt>
          <dd className="text-ink-2">{answer}</dd>
        </div>
      ))}
    </dl>
    <div>
      <ButtonLink to="/app">Open the App</ButtonLink>
    </div>
  </main>
);
