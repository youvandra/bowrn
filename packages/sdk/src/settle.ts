import type { Transaction } from "@stellar/stellar-sdk";
import type { Ledger } from "./ledger.ts";
import { expiry, hashOf, type Payment } from "./payment.ts";
import { pause } from "./service.ts";

interface SettleOptions {
  /** How long past the expiry to keep asking before answering `pending`. */
  patienceSeconds?: number;
  intervalMs?: number;
}

/**
 * Sends one signed payment until the ledger says what became of it. Only the same bytes are ever sent again, so it
 * cannot pay twice. It counts as failed only when the ledger recorded a failure, or passed the expiry without it.
 */
export async function settle(
  transaction: Transaction,
  ledger: Ledger,
  { patienceSeconds = 20, intervalMs = 2_000 }: SettleOptions = {},
): Promise<Payment> {
  const hash = hashOf(transaction);
  const expires = expiry(transaction);
  const answer = (status: Payment["status"]): Payment => ({
    hash,
    status,
    expiresAt: new Date(expires * 1000).toISOString(),
  });
  const giveUpAt = Math.max(expires * 1000, Date.now()) + patienceSeconds * 1000;

  for (;;) {
    const status = await attempt(transaction, hash, expires, ledger).catch(() => "pending" as const);
    if (status !== "pending" || Date.now() >= giveUpAt) return answer(status);
    await pause(intervalMs);
  }
}

async function attempt(
  transaction: Transaction,
  hash: string,
  expires: number,
  ledger: Ledger,
): Promise<Payment["status"]> {
  // The ledger is read before the lookup: a payment missing after a later ledger closed can never appear.
  const { closedAt } = await ledger.latest();
  const found = await ledger.transaction(hash);
  if (found) return found.successful ? "confirmed" : "failed";
  if (closedAt > expires) return "failed";
  const { outcome } = await ledger.submit(transaction);
  if (outcome === "applied") return "confirmed";
  // A rejection is not final either: an earlier copy of the same payment may still be on its way.
  return outcome === "failed" ? "failed" : "pending";
}
