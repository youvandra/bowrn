import type { Signer } from "@bowrn/sdk";
import { createContext, useContext } from "react";

/** Who is signed in, and the one way to use their key. The wallet does not know where the key lives. */
export type Session = { phase: "loading" } | { phase: "out"; signIn: EmailSignIn | DeviceSignIn } | SignedIn;

export interface EmailSignIn {
  by: "email";
  sendCode(email: string): Promise<void>;
  confirm(code: string): Promise<void>;
}
export interface DeviceSignIn {
  by: "device";
  start(): void;
  /** Goes on with a key that was saved. Answers false where another window has put a different key here. */
  restore(key: string): boolean;
}

export interface SignedIn {
  phase: "in";
  /** Shown in the settings. */
  name: string;
  /** Missing until the key exists. */
  address: string | undefined;
  /** Creates the key the first time. */
  signer(): Promise<Signer>;
  /** What proves this person to the service. */
  headers(): Promise<Record<string, string>>;
  canExportKey: boolean;
  /** Answers with the key, or with nothing when the sign-in provider showed it in a window of its own. */
  exportKey(): Promise<string | undefined>;
  /** Set where this browser holds the only copy of the key and it was never exported. */
  isKeyUnsaved?: boolean;
  /** Set where signing out destroys the only copy of the key. */
  signOutWarning?: string;
  signOut(): Promise<void>;
}

export const SessionContext = createContext<Session>({ phase: "loading" });
export const useSession = () => useContext(SessionContext);

export function useSignedIn(): SignedIn {
  const session = useSession();
  if (session.phase !== "in") throw new Error("This page needs a signed-in person.");
  return session;
}
