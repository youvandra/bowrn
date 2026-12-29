import {
  Blocks,
  CircleHelp,
  Coins,
  HandCoins,
  Hourglass,
  KeyRound,
  Lock,
  type LucideIcon,
  MailX,
  Pause,
  Plus,
  ShieldAlert,
  ShieldQuestion,
  Wallet,
} from "lucide-react";

export interface Answer {
  icon: LucideIcon;
  question: string;
  answer: string;
}

/** What people want to know before they start. */
export const FIRST_QUESTIONS: Answer[] = [
  {
    icon: Wallet,
    question: "Who holds my USDC?",
    answer:
      "Your address does, on Stellar. bowrn covers its reserve and cannot send your USDC anywhere beyond the opening fee and the limits you agree to.",
  },
  {
    icon: ShieldQuestion,
    question: "Has it been audited?",
    answer: "No. bowrn is a beta on the testnet, where USDC is free and worth nothing.",
  },
];

/** What people ask when something is not as they expected. */
export const HELP: Answer[] = [
  {
    icon: Hourglass,
    question: "My deposit has not arrived",
    answer:
      "Check three things at your exchange: the network was Stellar, the address matches group by group, and the withdrawal has left. An exchange can hold a withdrawal to a new address for a day or more.",
  },
  {
    icon: Blocks,
    question: "My USDC from Base has not arrived",
    answer:
      "Open Receive and choose From Base. The page shows how far it is. Most take under a minute, and some about 20 minutes. Your USDC cannot go to anyone else: the transfer names your address.",
  },
  {
    icon: Coins,
    question: "I sent less than 0.25 USDC",
    answer: "It waits in your address. Send turns on when the total reaches 0.25.",
  },
  {
    icon: HandCoins,
    question: "Someone paid less than I asked for",
    answer:
      "Open the request. You can wait for the rest, or take what is there and close it. Their link shows how much is missing.",
  },
  {
    icon: CircleHelp,
    question: "A payment has no answer yet",
    answer: "Open your wallet and choose Check. The same payment is checked, so it cannot leave twice.",
  },
  {
    icon: Pause,
    question: "My address is paused",
    answer: "No deposit came in 30 days. Restore it from your wallet, and it accepts deposits again.",
  },
  {
    icon: Lock,
    question: "My address is closed",
    answer:
      "You owe nothing, and you can open the same address again. The network refused payments sent while it was closed, so ask your exchange about them.",
  },
  import.meta.env.VITE_PRIVY_APP_ID
    ? {
        icon: MailX,
        question: "I lost access to my email",
        answer:
          "Recover your email account first: your sign-in is your email. If you exported your key, import it into another Stellar wallet. bowrn cannot see or reset it.",
      }
    : {
        icon: KeyRound,
        question: "I cleared my browser",
        answer:
          "Your key was in it. If you saved the key, open the wallet, choose I Have a Key and paste it. It works in other Stellar wallets too. If you did not save it, the address is lost: bowrn never had the key.",
      },
  {
    icon: ShieldAlert,
    question: "Someone asks for my key or code",
    answer:
      "It is a thief. Nobody from bowrn ever asks for either. Your key belongs only in a wallet that you opened yourself.",
  },
];

/** The same answers on the website and inside the wallet, opened one at a time. */
export const Answers = ({ items }: { items: Answer[] }) => (
  <div className="border-line border-b">
    {items.map(({ icon: Icon, question, answer }) => (
      <details key={question} name="answers" className="unfolds group border-line border-t">
        <summary className="flex min-h-15 items-center gap-4 py-3 font-medium marker:content-none hover:text-green">
          <Icon className="size-5 shrink-0 text-green" aria-hidden />
          <span className="flex-1">{question}</span>
          <Plus
            className="size-5 shrink-0 text-ink-2 transition-transform duration-200 group-open:rotate-45"
            aria-hidden
          />
        </summary>
        <p className="max-w-[36em] pb-5 pl-9 text-ink-2">{answer}</p>
      </details>
    ))}
  </div>
);
