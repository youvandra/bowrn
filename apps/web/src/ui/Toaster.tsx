import { Check, CircleAlert, Info, type LucideIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { type Message, type Toast, toast, useToast } from "./toast.ts";

const ICONS: Record<Message["tone"], LucideIcon> = { good: Check, problem: CircleAlert, info: Info };
const LOOKS: Record<Message["tone"], string> = {
  good: "bg-green text-canvas",
  problem: "bg-amber text-ink",
  info: "bg-forest text-canvas",
};
const SHORT_MS = 5_000;
const LONG_MS = 10_000;
const LEAVING_MS = 180;

/** Where toasts appear: at the top of a phone, away from the thumb's buttons, and at the bottom elsewhere. */
export function Toaster() {
  const shown = useToast();
  // In the wallet the letterbox takes the left side, and what is pressed is on the right.
  const { pathname } = useLocation();
  const isWallet = pathname.startsWith("/app");
  // biome-ignore lint/correctness/useExhaustiveDependencies: it runs for each new page
  useEffect(() => toast.clearProblem(), [pathname]);
  return (
    <div
      className={`pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex justify-center md:top-auto md:bottom-8 ${isWallet ? "md:left-[40%]" : ""}`}
    >
      {shown && <Card key={shown.id} {...shown} />}
    </div>
  );
}

function Card({ tone, title, text, icon }: Toast) {
  const [isHeld, setHeld] = useState(false);
  const [isLeaving, setLeaving] = useState(false);
  // Nobody has to race it: it waits while it is pointed at, or while the keyboard is on it.
  useEffect(() => {
    if (isHeld || isLeaving) return;
    const timer = setTimeout(() => setLeaving(true), tone === "problem" ? LONG_MS : SHORT_MS);
    return () => clearTimeout(timer);
  }, [isHeld, isLeaving, tone]);
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(toast.clear, LEAVING_MS);
    return () => clearTimeout(timer);
  }, [isLeaving]);
  const Icon = icon ?? ICONS[tone];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: nothing is pressed here, it only waits while it is read
    <div
      role={tone === "problem" ? "alert" : "status"}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`on-forest pointer-events-auto flex w-full max-w-[27rem] items-start gap-3.5 rounded-card bg-ink py-3 pr-2 pl-4 text-canvas shadow-toast ring-1 ring-on-forest-2/25 ${isLeaving ? "toast-out" : "toast-in"}`}
    >
      <span className={`mt-1.5 grid size-8 shrink-0 place-items-center rounded-full ${LOOKS[tone]}`}>
        <Icon className="size-4.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 self-center py-1">
        <p className="font-medium">{title}</p>
        {text && <p className="text-note text-on-forest-2">{text}</p>}
      </div>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => setLeaving(true)}
        className="grid size-11 shrink-0 place-items-center rounded-control text-on-forest-2 hover:text-canvas"
      >
        <X className="size-5" aria-hidden />
      </button>
    </div>
  );
}
