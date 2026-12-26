import { Link } from "react-router";
import { isTestnet } from "../isTestnet.ts";

export const Logo = () => (
  <span className="flex items-center gap-2.5">
    <Link to="/" className="text-title font-semibold tracking-tighter" aria-label="bowrn, home">
      bowrn
    </Link>
    {isTestnet && (
      <span className="mt-1 rounded-plate px-1.5 py-0.5 text-note inset-ring inset-ring-current/40">
        Testnet
      </span>
    )}
  </span>
);
