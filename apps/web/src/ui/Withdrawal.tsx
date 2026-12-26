import { Coins, type LucideIcon, Mail, Waypoints } from "lucide-react";

const CHOICES: { icon: LucideIcon; name: string; value: string; text: string }[] = [
  { icon: Coins, name: "Coin", value: "USDC", text: "Start small. At least 0.25 has to arrive." },
  {
    icon: Waypoints,
    name: "Network",
    value: "Stellar",
    text: "Some exchanges call it XLM. If it is missing, stop: no other network reaches this address.",
  },
  {
    icon: Mail,
    name: "Address",
    value: "Your bowrn address",
    text: "No memo needed. A new address can wait a day at some exchanges.",
  },
];

/** What to choose on the withdrawal page of an exchange. The same on the website and in the wallet. */
export const Withdrawal = () => (
  <ol className="grid gap-2.5">
    {CHOICES.map(({ icon: Icon, name, value, text }) => (
      <li
        key={name}
        className="grid grid-cols-[auto_1fr] items-center gap-x-4 rounded-control border border-line bg-surface px-4 py-3.5"
      >
        <span className="grid size-10 place-items-center rounded-full bg-sunken">
          <Icon className="size-5" aria-hidden />
        </span>
        <p>
          <span className="block text-ink-2 text-note">{name}</span>
          <span className="font-medium">{value}</span>
        </p>
        <p className="col-start-2 mt-1.5 text-ink-2 text-note">{text}</p>
      </li>
    ))}
  </ol>
);
