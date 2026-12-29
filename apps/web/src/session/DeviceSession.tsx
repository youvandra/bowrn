import { Keypair } from "@stellar/stellar-sdk";
import { type ReactNode, useMemo, useState } from "react";
import { type Session, SessionContext } from "./session.ts";

const SAVED_AS = "bowrn.testnet-key";
/** Holds the address whose key was shown, so nobody is reminded of what they did. */
const EXPORTED_AS = "bowrn.testnet-key-exported";

/** Testnet only: a throwaway key in this browser, so the wallet can be tried without an account anywhere. */
export default function DeviceSession({ children }: { children: ReactNode }) {
  const [secret, setSecret] = useState(() => localStorage.getItem(SAVED_AS));
  const [exported, setExported] = useState(() => localStorage.getItem(EXPORTED_AS));
  const session = useMemo<Session>(() => {
    if (!secret) {
      const start = () => {
        // Another tab may have started already, and its key is the only way to its address.
        const key = localStorage.getItem(SAVED_AS) ?? Keypair.random().secret();
        localStorage.setItem(SAVED_AS, key);
        setSecret(key);
      };
      const restore = (key: string) => {
        const held = localStorage.getItem(SAVED_AS);
        if (held && held !== key) return false;
        // It came from a copy, so nobody has to be asked to save it.
        const address = Keypair.fromSecret(key).publicKey();
        localStorage.setItem(SAVED_AS, key);
        localStorage.setItem(EXPORTED_AS, address);
        setExported(address);
        setSecret(key);
        return true;
      };
      return { phase: "out", signIn: { by: "device", start, restore } };
    }
    const key = Keypair.fromSecret(secret);
    const address = key.publicKey();
    const isKeyUnsaved = exported !== address;
    return {
      phase: "in",
      name: "This browser",
      address,
      signer: async () => ({ address, sign: async (hash) => key.sign(hash) }),
      headers: async () => ({}),
      canExportKey: true,
      exportKey: async () => {
        localStorage.setItem(EXPORTED_AS, address);
        setExported(address);
        return secret;
      },
      isKeyUnsaved,
      signOutWarning: isKeyUnsaved
        ? "This browser holds the only copy of your key. Signing out deletes it, and with it the way to your address."
        : "Signing out deletes your key from this browser. Only the copy you saved brings your address back.",
      signOut: async () => {
        localStorage.removeItem(SAVED_AS);
        localStorage.removeItem(EXPORTED_AS);
        setSecret(null);
      },
    };
  }, [secret, exported]);
  return <SessionContext value={session}>{children}</SessionContext>;
}
