import { type LucideIcon, Repeat, Undo2 } from "lucide-react";
import { useId, useState } from "react";

const FEE = 0.25;
const PROMISES: { icon: LucideIcon; name: string; text: string }[] = [
  { icon: Repeat, name: "Later deposits", text: "No fee" },
  {
    icon: Undo2,
    name: "Never used",
    text: "You owe nothing. Up to 0.25 USDC and 1 XLM left inside go to bowrn",
  },
];

/** Try an amount, and see what arrives. */
function FirstDeposit() {
  const id = useId();
  const [amount, setAmount] = useState(20);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-on-forest-2 text-lead">
          First deposit
        </label>
        <output htmlFor={id} className="text-lead tabular-nums">
          {amount.toFixed(2)} USDC
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={100}
        value={amount}
        onChange={({ target }) => setAmount(target.valueAsNumber)}
        style={{ "--part": `${((amount - 1) / 99) * 100}%` } as React.CSSProperties}
        className="slider mt-3 w-full"
      />
      <dl className="mt-7 grid grid-cols-[1fr_auto] gap-6">
        <div>
          <dt className="text-on-forest-2">You keep</dt>
          <dd className="text-h2 tabular-nums">{(amount - FEE).toFixed(2)} USDC</dd>
        </div>
        <div>
          <dt className="text-on-forest-2">And get</dt>
          <dd className="text-h2">1.6 XLM</dd>
        </div>
      </dl>
      <p className="mt-2 text-note text-on-forest-2">1.5 XLM of it stays locked as your reserve.</p>
    </div>
  );
}

export const Price = () => (
  <section id="price" className="on-forest bg-forest text-on-forest">
    <div className="page band grid items-center gap-x-20 gap-y-12 md:grid-cols-2">
      <h2 className="text-price">
        0.25 <span className="block text-h2">USDC, once.</span>
      </h2>
      <FirstDeposit />
      <ul className="grid gap-x-20 md:col-span-2 md:grid-cols-2">
        {PROMISES.map(({ icon: Icon, name, text }) => (
          <li key={name} className="grid grid-cols-[auto_1fr] gap-x-4 border-on-forest-2/30 border-t py-5">
            <Icon className="mt-0.5 size-5 text-amber" aria-hidden />
            <p>
              <span className="block font-medium">{name}</span>
              <span className="text-on-forest-2">{text}</span>
            </p>
          </li>
        ))}
      </ul>
    </div>
  </section>
);
