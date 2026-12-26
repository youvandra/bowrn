import {
  Memo,
  MuxedAccount,
  Operation,
  Account as Source,
  StrKey,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { toHex } from "./bytes.ts";
import { BowrnError } from "./errors.ts";
import type { Ledger, LedgerAccount } from "./ledger.ts";
import { fromUnits, parseAmount } from "./money.ts";
import type { Network } from "./network.ts";
import { isSignedBy } from "./signer.ts";

export interface PaymentMemo {
  type: "text" | "id" | "hash";
  value: string;
}

export interface PaymentRequest {
  /** A G address, or an M address that carries its own reference. */
  to: string;
  /** USDC as decimal text, such as "8.00". */
  amount: string;
  memo?: PaymentMemo;
}

/** `pending`: nobody knows yet. Resume it; paying again could pay twice. */
export interface Payment {
  hash: string;
  status: "confirmed" | "failed" | "pending";
  /** After this time the network can no longer accept it. */
  expiresAt: string;
}

const LIFETIME_SECONDS = 60;

/** Checks everything that can be known before signing, then builds the payment. */
export async function buildPayment(
  from: string,
  { to, amount, memo }: PaymentRequest,
  network: Network,
  ledger: Ledger,
): Promise<Transaction> {
  const units = parseAmount(amount);
  if (!units) throw new BowrnError("bad_amount");
  const receiver = receivingAccount(to);
  const muxed = receiver !== to;
  if (muxed && memo)
    throw new BowrnError("bad_memo", { detail: "this address already carries its reference" });
  const note = memo && readMemo(memo);

  const [source, destination, fee] = await Promise.all([
    ledger.account(from),
    ledger.account(receiver),
    ledger.feePerOperation(),
  ]).catch((cause: unknown) => {
    throw new BowrnError("stellar_unavailable", { cause });
  });
  if (!source || source.sponsoredEntries > 0) throw new BowrnError("not_active");
  checkDestination(destination, units, { own: receiver === from, named: muxed || note !== undefined });
  if (!source.usdc || source.usdc.spendable < units) throw new BowrnError("insufficient_usdc");
  if (source.spendableXlm < BigInt(fee)) throw new BowrnError("insufficient_xlm");

  const builder = new TransactionBuilder(new Source(from, source.sequence), {
    fee: fee.toString(),
    networkPassphrase: network.passphrase,
  })
    .addOperation(Operation.payment({ destination: to, asset: network.usdc, amount: fromUnits(units) }))
    .setTimeout(LIFETIME_SECONDS);
  if (note) builder.addMemo(note);
  return builder.build();
}

function receivingAccount(address: string): string {
  if (StrKey.isValidEd25519PublicKey(address)) return address;
  if (!StrKey.isValidMed25519PublicKey(address)) throw new BowrnError("bad_destination");
  return MuxedAccount.fromAddress(address, "0").baseAccount().accountId();
}

function checkDestination(
  account: LedgerAccount | undefined,
  units: bigint,
  { own, named }: { own: boolean; named: boolean },
) {
  if (own) throw new BowrnError("bad_destination", { detail: "this is your own address" });
  if (!account) throw new BowrnError("destination_missing");
  if (!account.usdc?.authorized || account.usdc.room < units) throw new BowrnError("destination_no_usdc");
  if (account.memoRequired && !named) throw new BowrnError("memo_required");
}

function readMemo({ type, value }: PaymentMemo): Memo {
  try {
    if (value === "") throw new RangeError("empty");
    if (type === "text") return Memo.text(value);
    if (type === "id") return Memo.id(value);
    if (!/^[0-9a-f]{64}$/i.test(value)) throw new RangeError("not 32 bytes of hex");
    return Memo.hash(value);
  } catch (cause) {
    throw new BowrnError("bad_memo", { cause });
  }
}

/** Reads a payment saved earlier. Refuses anything that is not a signed payment from this address. */
export function readPayment(xdr: string, from: string, network: Network): Transaction {
  let parsed: ReturnType<typeof TransactionBuilder.fromXDR>;
  try {
    parsed = TransactionBuilder.fromXDR(xdr, network.passphrase);
  } catch (cause) {
    throw new BowrnError("bad_payment", { cause });
  }
  const valid =
    parsed instanceof Transaction &&
    parsed.source === from &&
    isSignedBy(parsed, from) &&
    parsed.operations.length === 1 &&
    parsed.operations[0]?.type === "payment" &&
    expiry(parsed) > 0;
  if (!valid) throw new BowrnError("bad_payment");
  return parsed as Transaction;
}

export const expiry = (transaction: Transaction) => Number(transaction.timeBounds?.maxTime ?? 0);
export const hashOf = (transaction: Transaction) => toHex(transaction.hash());
