import { hashOf, type Network } from "@bowrn/sdk/protocol";
import {
  Account,
  type Keypair,
  type Operation,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import type { Chain } from "./chain.ts";
import { type Log, reasonOf } from "./log.ts";
import { Patience } from "./patience.ts";
import type { Loan, SavedPermit, Send, SendKind, Store } from "./store.ts";

export type Result = Send["status"];
/** Called inside the database transaction that ends a send, so both are saved or neither is. */
export type OnFinished = (send: Send, result: Exclude<Result, "pending">, xlmReceived: bigint) => void;

/** These use the sponsor's own sequence number, so only one can be on its way. */
const BY_SPONSOR: ReadonlySet<SendKind> = new Set(["open", "topup", "refund"]);
/** These make us cover a reserve, which only the permits saved with them bring back. */
const COVERING: ReadonlySet<SendKind> = new Set(["open", "restore"]);
/** These send what XLM is left on an address to us. */
const CLOSING: ReadonlySet<SendKind> = new Set(["close", "expire", "bury"]);
/** The network says these before it uses a number up, and time can only make them go away. */
const TOO_SOON = /tx_too_early|minseq_age/;
const LIFETIME_SECONDS = 60;
const RAISE_AFTER_SECONDS = 30;
const MAX_BID = 200_000;

type XdrOperation = ReturnType<typeof Operation.payment>;

/**
 * Everything this service sends goes through here: saved first, then sent, then settled by what the ledger says.
 * The same bytes are sent until the network recorded them or can never accept them again.
 */
export class Outbox {
  readonly #store: Store;
  readonly #chain: Chain;
  readonly #sponsor: Keypair;
  readonly #network: Network;
  readonly #log: Log;
  readonly #onFinished: OnFinished;
  readonly #isCopied: (loanId: number) => Promise<boolean>;
  readonly #doubtSeconds: number;
  readonly #absent = new Patience();

  constructor(parts: {
    store: Store;
    chain: Chain;
    sponsor: Keypair;
    network: Network;
    log: Log;
    onFinished: OnFinished;
    /** Whether the permits of a loan are safe outside this server. */
    isCopied: (loanId: number) => Promise<boolean>;
    /** How long a send has to stay unseen before it counts as never landed. */
    doubtSeconds: number;
  }) {
    this.#store = parts.store;
    this.#chain = parts.chain;
    this.#sponsor = parts.sponsor;
    this.#network = parts.network;
    this.#log = parts.log;
    this.#onFinished = parts.onFinished;
    this.#isCopied = parts.isCopied;
    this.#doubtSeconds = parts.doubtSeconds;
  }

  /** Whether the sponsor's next number is still taken by something unresolved. */
  isSponsorBusy(): boolean {
    return this.#store.pendingSends().some(({ kind }) => BY_SPONSOR.has(kind));
  }

  /** Saves an opening its owner already signed. */
  addOpening(loan: Loan, opening: Transaction): Send {
    if (loan.kind !== "restore") opening.sign(this.#sponsor);
    return this.#save(loan, loan.kind === "restore" ? "restore" : "open", opening);
  }

  addPermit(loan: Loan, { kind, position, xdr }: SavedPermit): Send {
    const transaction = this.#read(xdr);
    // These also move the sponsor's XLM.
    if (kind === "repay" || kind === "handover") transaction.sign(this.#sponsor);
    return this.#save(loan, kind, transaction, position);
  }

  /** Builds a transaction of the sponsor's own. `alongside` is saved together with it. */
  async addOwn(
    loan: Loan,
    kind: "topup" | "refund",
    operations: XdrOperation[],
    alongside: () => void = () => undefined,
  ): Promise<Send> {
    const address = this.#sponsor.publicKey();
    const [account, fee] = await Promise.all([this.#chain.account(address), this.#chain.feePerOperation()]);
    if (!account) throw new Error("The sponsor account does not exist.");
    const builder = new TransactionBuilder(new Account(address, account.sequence), {
      fee: String(fee),
      networkPassphrase: this.#network.passphrase,
    }).setTimeout(LIFETIME_SECONDS);
    for (const operation of operations) builder.addOperation(operation);
    const transaction = builder.build();
    transaction.sign(this.#sponsor);
    return this.#store.atomically(() => {
      alongside();
      return this.#save(loan, kind, transaction);
    });
  }

  /**
   * Tries once to bring a send to its end. `pending` means it has to be tried again. `isFirst` says that these bytes
   * were saved a moment ago and never sent, so a refusal is final at once.
   */
  async deliver(send: Send, { isFirst = false } = {}): Promise<Result> {
    try {
      return await this.#attempt(send, this.#read(send.xdr), isFirst);
    } catch (error) {
      // Whatever broke, the row stays pending and the ledger is asked again.
      this.#log("send.unclear", { send: send.id, kind: send.kind, reason: reasonOf(error) });
      return "pending";
    }
  }

  async #attempt(send: Send, transaction: Transaction, isFirst: boolean): Promise<Result> {
    const known = await this.#lookUp(send);
    if (known) return known;
    if (COVERING.has(send.kind) && !(await this.#isCopied(send.loanId)))
      return this.#giveUpIfLost(send, transaction, isFirst);
    const result = await this.#chain.submit(await this.#envelope(send, transaction));
    if (result.outcome === "applied" || result.outcome === "failed")
      return this.#finish(send, result.outcome);
    if (result.outcome === "unknown") return "pending";

    const codes = result.codes.join(" ");
    this.#log("send.rejected", { send: send.id, kind: send.kind, codes });
    if (TOO_SOON.test(codes)) return this.#finish(send, "dead");
    return this.#giveUpIfLost(send, transaction, isFirst);
  }

  async #giveUpIfLost(send: Send, transaction: Transaction, isFirst: boolean): Promise<Result> {
    // An earlier copy may have landed, so it is dead only if it cannot land now and did not land before.
    if (!(await this.#canNeverLand(transaction))) return "pending";
    const landed = await this.#lookUp(send);
    if (landed) return landed;
    const isCertain = isFirst || this.#absent.hasLasted(send.hash, this.#doubtSeconds);
    return isCertain ? this.#finish(send, "dead") : "pending";
  }

  async #lookUp(send: Send): Promise<Result | undefined> {
    const found = await this.#chain.transaction(send.hash);
    return found && this.#finish(send, found.successful ? "applied" : "failed");
  }

  async #canNeverLand(transaction: Transaction): Promise<boolean> {
    const [latest, source] = await Promise.all([
      this.#chain.latest(),
      this.#chain.account(transaction.source),
    ]);
    const lastLedger = transaction.ledgerBounds?.maxLedger ?? 0;
    const lastTime = Number(transaction.timeBounds?.maxTime ?? 0);
    return (
      !source ||
      BigInt(source.sequence) >= BigInt(transaction.sequence) ||
      (lastLedger > 0 && latest.sequence >= lastLedger) ||
      (lastTime > 0 && latest.closedAt > lastTime)
    );
  }

  /** What the owner signed goes inside a transaction that pays the fee, with a higher bid the longer it waits. */
  async #envelope(send: Send, transaction: Transaction): Promise<Parameters<Chain["submit"]>[0]> {
    if (BY_SPONSOR.has(send.kind)) return transaction;
    const waited = Date.now() / 1000 - send.createdAt;
    const raises = Math.min(2, Math.floor(waited / RAISE_AFTER_SECONDS));
    const bid = Math.min(MAX_BID, (await this.#chain.feePerOperation()) * 10 ** raises);
    const passphrase = this.#network.passphrase;
    const outer = TransactionBuilder.buildFeeBumpTransaction(
      this.#sponsor,
      String(bid),
      transaction,
      passphrase,
    );
    outer.sign(this.#sponsor);
    return outer;
  }

  async #finish(send: Send, result: Exclude<Result, "pending">): Promise<Result> {
    const closed = CLOSING.has(send.kind) && result === "applied";
    const received = closed ? await this.#chain.xlmReceived(send.hash, this.#sponsor.publicKey()) : 0n;
    this.#store.atomically(() => {
      this.#store.finishSend(send.id, result);
      this.#onFinished(send, result, received);
    });
    this.#absent.forget(send.hash);
    this.#log(`send.${result}`, { send: send.id, loan: send.loanId, kind: send.kind, hash: send.hash });
    return result;
  }

  #save(loan: Loan, kind: SendKind, transaction: Transaction, position?: number): Send {
    return this.#store.addSend({
      loanId: loan.id,
      kind,
      position,
      xdr: transaction.toXDR(),
      hash: hashOf(transaction),
      createdAt: Math.floor(Date.now() / 1000),
    });
  }

  #read(xdr: string): Transaction {
    return TransactionBuilder.fromXDR(xdr, this.#network.passphrase) as Transaction;
  }
}
