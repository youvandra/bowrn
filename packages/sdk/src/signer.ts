import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { fromBase64, toBase64 } from "./bytes.ts";
import { BowrnError } from "./errors.ts";

/** Anything that can sign a 32-byte hash with the address's key. The key itself never reaches bowrn. */
export interface Signer {
  address: string;
  sign(hash: Uint8Array): Promise<Uint8Array>;
}

/** Signs and checks the result, so a wrong key is found here and not by the network. Returns base64. */
export async function signTransaction(signer: Signer, transaction: Transaction): Promise<string> {
  const signature = toBase64(await signer.sign(transaction.hash()));
  if (!attachSignature(transaction, signer.address, signature)) throw new BowrnError("bad_signature");
  return signature;
}

/** Whether the transaction, exactly as it is now, carries a valid signature from this address. */
export function isSignedBy(transaction: Transaction | FeeBumpTransaction, address: string): boolean {
  const key = Keypair.fromPublicKey(address);
  const hash = transaction.hash();
  return transaction.signatures.some(({ signature }) => key.verify(hash, signature.value));
}

/** Adds a base64 signature if it is valid for this address. Returns whether it was. */
export function attachSignature(
  transaction: Transaction | FeeBumpTransaction,
  address: string,
  signature: string,
): boolean {
  const raw = fromBase64(signature);
  if (raw?.length !== 64 || !Keypair.fromPublicKey(address).verify(transaction.hash(), raw)) return false;
  transaction.addSignature(address, signature);
  return true;
}
