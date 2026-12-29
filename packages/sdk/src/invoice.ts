import {
  Account,
  type FeeBumpTransaction,
  hash,
  Keypair,
  Operation,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { toBase64 } from "./bytes.ts";
import { BowrnError } from "./errors.ts";
import type { Ledger } from "./ledger.ts";
import { fromUnits, toUnits } from "./money.ts";
import type { Network } from "./network.ts";
import { checkBase, checkDate } from "./offer.ts";
import { readOpening } from "./opening.ts";
import { hashOf } from "./payment.ts";
import { slotOf } from "./permits.ts";
import type { Signer } from "./signer.ts";

/** Changes whenever a permit of an invoice is built differently. */
export const INVOICE_VERSION = 1;

/** An address for one payment. It takes this amount and no more, and what arrives can only go to `payee`. */
export interface InvoiceInputs {
  address: string;
  sponsor: string;
  payee: string;
  amount: string;
  base: string;
  /** Unix time after which it closes if nothing arrived. */
  dueAt: number;
}

/**
 * Each permit works once, even when it fails, and using one kills every permit before it. So there is a `settle` after
 * each `expire`: the whole amount can land just before an expiry. A `bury` is for an address that is empty already.
 */
const ORDER = ["settle", "settle", "expire", "settle", "expire", "settle", "bury", "bury"] as const;

export interface InvoicePermit {
  kind: (typeof ORDER)[number];
  transaction: Transaction;
}

export function buildInvoicePermits(inputs: InvoiceInputs, network: Network): InvoicePermit[] {
  const { address, sponsor, payee, amount, base, dueAt } = inputs;
  const { usdc } = network;
  // Without its USDC line the address refuses a second payment at once.
  const refuseMore = () => Operation.changeTrust({ asset: usdc, limit: "0" });
  const merge = () => Operation.accountMerge({ destination: sponsor });
  const operations = {
    settle: () => [Operation.payment({ destination: payee, asset: usdc, amount }), refuseMore()],
    expire: () => [refuseMore(), merge()],
    bury: () => [merge()],
  };
  return ORDER.map((kind, index) => {
    const source = new Account(address, (BigInt(slotOf(base, BigInt(index + 1))) - 1n).toString());
    const builder = new TransactionBuilder(source, {
      fee: "100",
      networkPassphrase: network.passphrase,
      timebounds: { minTime: kind === "expire" ? dueAt : 0, maxTime: 0 },
    }).setMinAccountSequence(base);
    for (const operation of operations[kind]()) builder.addOperation(operation);
    return { kind, transaction: builder.build() };
  });
}

/** What the service proposes for an invoice. Nothing in it is trusted: see `checkInvoiceOffer`. */
export interface InvoiceOffer {
  id: string;
  version: number;
  sponsor: string;
  base: string;
  dueAt: number;
  /** The opening transaction, unsigned. */
  opening: string;
}

interface InvoiceOfferContext extends Pick<InvoiceInputs, "address" | "sponsor" | "payee" | "amount"> {
  payWithinSeconds: number;
  network: Network;
  ledger: Ledger;
}

/** Returns the transactions to sign, all built here from what was asked for. */
export async function checkInvoiceOffer(
  offer: InvoiceOffer,
  { payWithinSeconds, network, ledger, ...asked }: InvoiceOfferContext,
): Promise<Transaction[]> {
  if (offer.version !== INVOICE_VERSION) throw new BowrnError("sdk_outdated");
  if (offer.sponsor !== asked.sponsor) throw new BowrnError("bad_offer", { detail: "unknown sponsor" });
  const [latest, account] = await Promise.all([ledger.latest(), ledger.account(asked.address)]);
  if (account) throw new BowrnError("address_exists");
  checkBase(offer.base, latest.sequence);
  checkDate(offer.dueAt, Date.now() / 1000 + payWithinSeconds);
  const expected = { ...asked, base: offer.base, limit: asked.amount };
  const opening = readOpening("open", offer.opening, expected, network);
  if (!opening) throw new BowrnError("bad_offer", { detail: "opening transaction" });
  const permits = buildInvoicePermits({ ...asked, base: offer.base, dueAt: offer.dueAt }, network);
  return [opening, ...permits.map(({ transaction }) => transaction)];
}

/** What the payee signs, so nobody can put an invoice on someone else's list. */
export const approvalOf = (opening: Transaction): Uint8Array => hash(`bowrn invoice v1\n${hashOf(opening)}`);

/**
 * The key of an invoice comes from a signature of the payee's own key, so it is never saved and never lost: whoever
 * has the payee's key can make it again. An Ed25519 signature is the same each time, and a signer where it is not is
 * refused before anything opens.
 */
export async function invoiceSigner(signer: Signer, number: number, network: Network): Promise<Signer> {
  const message = hash(`bowrn invoice key v1\n${network.passphrase}\n${signer.address}\n${number}`);
  const [first, second] = [await signer.sign(message), await signer.sign(message)];
  const isGood = Keypair.fromPublicKey(signer.address).verify(message, first);
  if (!isGood || toBase64(first) !== toBase64(second)) throw new BowrnError("bad_signature");
  const pair = Keypair.fromRawEd25519Seed(hash(first));
  return { address: pair.publicKey(), sign: async (bytes) => pair.sign(bytes) };
}

const LIFETIME_SECONDS = 60;

/**
 * Sends everything on an invoice to its payee and makes it refuse more. The payee pays the network, so it works while
 * the bowrn service is down. Closing the empty address is left to the service.
 */
export async function buildInvoiceClosing(
  address: string,
  payee: string,
  network: Network,
  ledger: Ledger,
): Promise<{ inner: Transaction; wrap: () => FeeBumpTransaction }> {
  const [account, own, fee] = await Promise.all([
    ledger.account(address),
    ledger.account(payee),
    ledger.feePerOperation(),
  ]).catch((cause: unknown) => {
    throw new BowrnError("stellar_unavailable", { cause });
  });
  if (!account?.usdc) throw new BowrnError("invoice_over");
  const { balance } = account.usdc;
  if (balance > 0n && (!own?.usdc?.authorized || own.usdc.room < balance))
    throw new BowrnError("destination_no_usdc");
  const builder = new TransactionBuilder(new Account(address, account.sequence), {
    fee: "0",
    networkPassphrase: network.passphrase,
  }).setTimeout(LIFETIME_SECONDS);
  if (balance > 0n)
    builder.addOperation(
      Operation.payment({ destination: payee, asset: network.usdc, amount: fromUnits(balance) }),
    );
  const inner = builder.addOperation(Operation.changeTrust({ asset: network.usdc, limit: "0" })).build();
  // The network counts the transaction around it as one operation more.
  if ((own?.spendableXlm ?? 0n) < BigInt(fee * (inner.operations.length + 1)))
    throw new BowrnError("insufficient_xlm");
  return {
    inner,
    // Built after the inside is signed, because it carries those signatures.
    wrap: () => TransactionBuilder.buildFeeBumpTransaction(payee, String(fee), inner, network.passphrase),
  };
}

export const isAmount = (units: bigint | undefined): units is bigint =>
  units !== undefined && units >= toUnits("0.01");
