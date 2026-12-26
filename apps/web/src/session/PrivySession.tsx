import type { Signer } from "@bowrn/sdk";
import {
  getIdentityToken,
  PrivyProvider,
  type User,
  useLoginWithEmail,
  usePrivy,
  useUser,
} from "@privy-io/react-auth";
import { useCreateWallet, useExportWallet, useSignRawHash } from "@privy-io/react-auth/extended-chains";
import { type ReactNode, useEffect, useMemo, useRef } from "react";
import { config } from "../wallet/config.ts";
import { type Session, SessionContext } from "./session.ts";

/** Sign-in by email. Privy keeps the key and signs with it; bowrn never sees it. */
export default function PrivySession({ appId, children }: { appId: string; children: ReactNode }) {
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["email"],
        embeddedWallets: { showWalletUIs: false },
        appearance: { theme: "light" },
      }}
    >
      <Bridge>{children}</Bridge>
    </PrivyProvider>
  );
}

const CHAIN = "stellar";
const WALLET_WAIT_MS = 10_000;

const addressOf = (user: User | null) =>
  user?.linkedAccounts.flatMap((account) =>
    account.type === "wallet" && account.chainType === (CHAIN as string) ? [account.address] : [],
  )[0];

function Bridge({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, logout, getAccessToken } = usePrivy();
  const { refreshUser } = useUser();
  const { sendCode, loginWithCode } = useLoginWithEmail();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const { exportWallet } = useExportWallet();

  // Privy's functions remember the user of the render they came from, so a key made a moment ago is
  // only known to the newest ones.
  const latest = useRef({ user, signRawHash });
  useEffect(() => {
    latest.current = { user, signRawHash };
  });
  const calls = { logout, getAccessToken, refreshUser, sendCode, loginWithCode, createWallet, exportWallet };
  const api = useRef(calls);
  useEffect(() => {
    api.current = calls;
  });

  const address = addressOf(user);
  const email = user?.email?.address;
  const session = useMemo<Session>(() => {
    if (!ready) return { phase: "loading" };
    if (!authenticated) {
      return {
        phase: "out",
        signIn: {
          by: "email",
          sendCode: (to) => api.current.sendCode({ email: to }),
          confirm: (code) => api.current.loginWithCode({ code }),
        },
      };
    }
    const signerFor = (own: string): Signer => ({
      address: own,
      sign: async (hash) => {
        const request = { address: own, chainType: CHAIN, hash: `0x${toHex(hash)}` } as const;
        return fromHex((await latest.current.signRawHash(request)).signature);
      },
    });
    return {
      phase: "in",
      name: email ?? "Your email",
      address,
      signer: async () => {
        const known = addressOf(latest.current.user);
        if (known) return signerFor(known);
        const { wallet } = await api.current.createWallet({ chainType: CHAIN });
        // The service reads the address from the identity token, which is renewed with the user.
        await api.current.refreshUser();
        await until(() => addressOf(latest.current.user) === wallet.address);
        return signerFor(wallet.address);
      },
      headers: async () => {
        const [access, identity] = await Promise.all([api.current.getAccessToken(), getIdentityToken()]);
        return { authorization: `Bearer ${access ?? ""}`, "privy-id-token": identity ?? "" };
      },
      canExportKey: config.canExportKey,
      exportKey: async () => {
        if (address) await api.current.exportWallet({ address });
        return undefined;
      },
      signOut: () => api.current.logout(),
    };
  }, [ready, authenticated, address, email]);
  return <SessionContext value={session}>{children}</SessionContext>;
}

async function until(condition: () => boolean) {
  const end = Date.now() + WALLET_WAIT_MS;
  while (!condition()) {
    if (Date.now() > end) throw new Error("Privy made the key and does not list it yet.");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (text: string) =>
  Uint8Array.from(text.replace(/^0x/, "").match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
