import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { tidyAddress } from "./draft.ts";

/** Keys are written like addresses: capital letters, and often copied with spaces or line breaks. */
export const tidyKey = tidyAddress;

export const addressOf = (key: string) => Keypair.fromSecret(key).publicKey();

/** What can be seen to be wrong with a key without asking anyone. */
export function problemOfKey(key: string): string | undefined {
  if (!key) return "Paste the key you saved.";
  if (StrKey.isValidEd25519SecretSeed(key)) return undefined;
  if (StrKey.isValidEd25519PublicKey(key)) return "This is an address. Your key begins with S.";
  if (/^S[A-Z2-7]{55}$/.test(key)) return "This key has a wrong character. Copy it again.";
  if (/^S[A-Z2-7]*$/.test(key))
    return key.length < 56
      ? "A part of this key is missing. Copy it again."
      : "This key is too long. Copy it again.";
  return "This is not a Stellar key. One begins with S.";
}
