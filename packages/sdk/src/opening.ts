import { Account, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Network } from "./network.ts";
import { ledgerOfBase } from "./permits.ts";

/** `open` creates the address. `restore` lifts a pause on one that already exists, and replaces its permits. */
export type OpeningKind = "open" | "restore";

interface OpeningInputs {
  address: string;
  base: string;
  /** The account that sends it, at its current sequence: the sponsor for `open`, the address for `restore`. */
  source: Account;
  feePerOperation: string;
  /** The most USDC it may hold. Without one it takes any amount. */
  limit?: string | undefined;
}

export function buildOpening(kind: OpeningKind, inputs: OpeningInputs, network: Network): Transaction {
  const { address, base, source, feePerOperation, limit } = inputs;
  const { usdc } = network;
  const operations =
    kind === "open"
      ? [
          Operation.beginSponsoringFutureReserves({ sponsoredId: address }),
          Operation.createAccount({ destination: address, startingBalance: "0" }),
          Operation.changeTrust({ asset: usdc, source: address, ...(limit && { limit }) }),
          Operation.endSponsoringFutureReserves({ source: address }),
          Operation.bumpSequence({ bumpTo: base, source: address }),
        ]
      : [Operation.changeTrust({ asset: usdc }), Operation.bumpSequence({ bumpTo: base })];

  // Past this ledger the network gives new accounts a higher number than the base, and every permit would be dead.
  const builder = new TransactionBuilder(source, {
    fee: feePerOperation,
    networkPassphrase: network.passphrase,
    timebounds: { minTime: 0, maxTime: 0 },
  }).setLedgerbounds(0, ledgerOfBase(base));
  for (const operation of operations) builder.addOperation(operation);
  return builder.build();
}

/** Reads an opening someone else built. Returns undefined unless it is byte for byte the one we would build. */
export function readOpening(
  kind: OpeningKind,
  xdr: string,
  expected: { address: string; sponsor: string; base: string; sequence?: string; limit?: string },
  network: Network,
): Transaction | undefined {
  let parsed: ReturnType<typeof TransactionBuilder.fromXDR>;
  try {
    parsed = TransactionBuilder.fromXDR(xdr, network.passphrase);
  } catch {
    return undefined;
  }
  if (!(parsed instanceof Transaction)) return undefined;
  const from = kind === "open" ? expected.sponsor : expected.address;
  const previous = (BigInt(parsed.sequence) - 1n).toString();
  if (expected.sequence !== undefined && expected.sequence !== previous) return undefined;
  const feePerOperation = (BigInt(parsed.fee) / BigInt(parsed.operations.length || 1)).toString();
  const { address, base, limit } = expected;
  const inputs = { address, base, limit, source: new Account(from, previous), feePerOperation };
  const ours = buildOpening(kind, inputs, network);
  return ours.toXDR() === withoutSignatures(parsed).toXDR() ? parsed : undefined;
}

function withoutSignatures(transaction: Transaction): Transaction {
  const copy = new Transaction(transaction.toEnvelope(), transaction.networkPassphrase);
  copy.signatures.length = 0;
  return copy;
}
