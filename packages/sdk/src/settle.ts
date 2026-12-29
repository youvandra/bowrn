import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import type { Ledger } from "./ledger.ts";
import { expiry, hashOf, type Payment } from "./payment.ts";
import { pause } from "./service.ts";

/** Horizon is many servers, and one can be a few ledgers behind another. A missing payment is believed after this. */
const DOUBT_SECONDS = 10;

interface SettleOptions {
  /** How long past the expiry to keep asking before answering `pending`. */
  patienceSeconds?: number;
  intervalMs?: number;
  /** What is sent, where someone else pays the network for it. */
  envelope?: FeeBumpTransaction;
}

/**
 * Sends one signed payment until the ledger says what became of it. Only the same bytes are ever sent again, so it
 * cannot pay twice. It counts as failed only when the ledger recorded a failure, or is well past the expiry without it.
 */
export async function settle(
  transaction: Transaction,
  ledger: Ledger,
  { patienceSeconds = 30, intervalMs = 2_000, envelope }: SettleOptions = {},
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
    const status = await attempt(envelope ?? transaction, hash, expires, ledger).catch(
      () => "pending" as const,
    );
    if (status !== "pending" || Date.now() >= giveUpAt) return answer(status);
    await pause(intervalMs);
  }
}

async function attempt(
  transaction: Transaction | FeeBumpTransaction,
  hash: string,
  expires: number,
  ledger: Ledger,
): Promise<Payment["status"]> {
  // The ledger is read before the lookup, so the lookup is never older than what it is compared with by much.
  const { closedAt } = await ledger.latest();
  const found = await ledger.transaction(hash);
  if (found) return found.successful ? "confirmed" : "failed";
  if (closedAt > expires) return closedAt > expires + DOUBT_SECONDS ? "failed" : "pending";
  const { outcome } = await ledger.submit(transaction);
  if (outcome === "applied") return "confirmed";
  // A rejection is not final either: an earlier copy of the same payment may still be on its way.
  return outcome === "failed" ? "failed" : "pending";
}
