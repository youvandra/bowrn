import { RotateCcw } from "lucide-react";
import { Button } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";

/** The page itself failed. Money is on Stellar and does not depend on it. */
export const BrokenPage = () => (
  <main className="page grid min-h-dvh content-center gap-6 py-12">
    <Logo />
    <h1 className="text-h2">This page stopped working.</h1>
    <p className="text-ink-2 text-lead">Your USDC is on Stellar and is not affected.</p>
    <div>
      <Button onClick={() => location.reload()}>
        <RotateCcw aria-hidden />
        Reload
      </Button>
    </div>
  </main>
);
