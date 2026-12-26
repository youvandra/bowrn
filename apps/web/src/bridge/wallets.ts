import { useEffect, useState } from "react";
import type { EIP1193Provider } from "viem";

export interface FoundWallet {
  id: string;
  name: string;
  provider: EIP1193Provider;
}
interface Announcement {
  info: { uuid: string; name: string };
  provider: EIP1193Provider;
}

/** The Ethereum wallets in this browser. Each one answers with its name (EIP-6963). An older one is only there. */
export function useWallets(): FoundWallet[] {
  const [wallets, setWallets] = useState<FoundWallet[]>([]);
  useEffect(() => {
    const hear = (event: Event) => {
      const { info, provider } = (event as CustomEvent<Announcement>).detail;
      setWallets((known) =>
        known.some(({ id }) => id === info.uuid)
          ? known
          : [...known, { id: info.uuid, name: info.name, provider }],
      );
    };
    addEventListener("eip6963:announceProvider", hear);
    dispatchEvent(new Event("eip6963:requestProvider"));
    return () => removeEventListener("eip6963:announceProvider", hear);
  }, []);
  const older = (globalThis as { ethereum?: EIP1193Provider }).ethereum;
  if (wallets.length > 0 || !older) return wallets;
  return [{ id: "browser", name: "Browser Wallet", provider: older }];
}
