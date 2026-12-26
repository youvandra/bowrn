import { useEffect, useState } from "react";
import type { EIP1193Provider } from "viem";

export interface FoundWallet {
  id: string;
  name: string;
  /** Its own logo, inside the text of the address, so nothing is loaded from elsewhere. */
  icon: string | undefined;
  provider: EIP1193Provider;
}
interface Announcement {
  info: { uuid: string; name: string; icon?: string };
  provider: EIP1193Provider;
}

const logoOf = (icon = "") => (icon.startsWith("data:image/") ? icon : undefined);

/** The Ethereum wallets in this browser. Each one answers with its name (EIP-6963). An older one is only there. */
export function useWallets(): FoundWallet[] {
  const [wallets, setWallets] = useState<FoundWallet[]>([]);
  useEffect(() => {
    const hear = (event: Event) => {
      const { info, provider } = (event as CustomEvent<Announcement>).detail;
      setWallets((known) =>
        known.some(({ id }) => id === info.uuid)
          ? known
          : [...known, { id: info.uuid, name: info.name, icon: logoOf(info.icon), provider }].sort((a, b) =>
              a.name.localeCompare(b.name),
            ),
      );
    };
    addEventListener("eip6963:announceProvider", hear);
    dispatchEvent(new Event("eip6963:requestProvider"));
    return () => removeEventListener("eip6963:announceProvider", hear);
  }, []);
  const older = (globalThis as { ethereum?: EIP1193Provider }).ethereum;
  if (wallets.length > 0 || !older) return wallets;
  return [{ id: "browser", name: "Browser Wallet", icon: undefined, provider: older }];
}

const PLACE = "bowrn.base-wallet";

/** The wallet to connect: the one chosen here, else the one used last time, else the best known one. */
export function useChosenWallet(wallets: FoundWallet[]) {
  const [name, setName] = useState(() => localStorage.getItem(PLACE) ?? "MetaMask");
  const chosen = wallets.find((wallet) => wallet.name === name) ?? wallets[0];
  const choose = (next: string) => {
    localStorage.setItem(PLACE, next);
    setName(next);
  };
  return [chosen, choose] as const;
}
