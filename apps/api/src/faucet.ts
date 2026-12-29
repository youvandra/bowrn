import {
  BowrnError,
  buildPayment,
  fromUnits,
  type Ledger,
  type Network,
  settle,
  toUnits,
} from "@bowrn/sdk/protocol";
import { Account, type Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Log } from "./log.ts";
import type { Store } from "./store.ts";

/** The most one payment can be. */
const MOST_USDC = "5";
/** Below this it is time to add some. */
const LOW = toUnits("50");
/** Payments in one transaction. The network allows 100. */
const MOST = 20;
const LIFETIME_SECONDS = 60;

export interface TestPayment {
  from: string;
  hash: string;
}
interface Request {
  to: string;
  amount: string;
  resolve(payment: TestPayment): void;
  reject(error: unknown): void;
}

/**
 * Sends test USDC from an account of its own, the way an exchange sends a withdrawal. Whoever asks while a payment is
 * on its way shares the next one, because a caller gives up after 20 seconds and each payment takes about five.
 */
export class Faucet {
  readonly #key: Keypair;
  readonly #network: Network;
  readonly #ledger: Ledger;
  readonly #store: Store;
  readonly #log: Log;
  readonly #waiting: Request[] = [];
  #isSending = false;

  constructor(parts: { key: Keypair; network: Network; ledger: Ledger; store: Store; log: Log }) {
    this.#key = parts.key;
    this.#network = parts.network;
    this.#ledger = parts.ledger;
    this.#store = parts.store;
    this.#log = parts.log;
  }

  send(to: string, amount: string): Promise<TestPayment> {
    return new Promise((resolve, reject) => {
      this.#waiting.push({ to, amount, resolve, reject });
      if (!this.#isSending) void this.#sendAll();
    });
  }

  async #sendAll() {
    this.#isSending = true;
    while (this.#waiting.length > 0) {
      const requests = this.#waiting.splice(0, MOST);
      try {
        await this.#pay(requests);
      } catch (cause) {
        // Those that were answered already do not hear this.
        for (const { reject } of requests) reject(new BowrnError("unavailable", { cause }));
      }
    }
    this.#isSending = false;
  }

  async #pay(requests: Request[]) {
    const from = this.#key.publicKey();
    const source = await this.#ledger.account(from);
    if (!source) throw new Error("The faucet's account does not exist.");
    const left = source.usdc?.spendable ?? 0n;
    this.#watch(left);
    const paid = requests.slice(0, Number(left / toUnits(MOST_USDC)));
    for (const { reject } of requests.slice(paid.length))
      reject(new BowrnError("unavailable", { detail: "the test money is used up" }));

    // One address that cannot be paid would spoil the transaction for all of them.
    const checks = await Promise.allSettled(
      paid.map(({ to, amount }) => buildPayment(from, { to, amount }, this.#network, this.#ledger)),
    );
    const payable = paid.filter(({ reject }, index) => {
      const check = checks[index];
      if (check?.status === "rejected") reject(check.reason);
      return check?.status === "fulfilled";
    });
    if (payable.length === 0) return;

    const builder = new TransactionBuilder(new Account(from, source.sequence), {
      fee: String(await this.#ledger.feePerOperation()),
      networkPassphrase: this.#network.passphrase,
    }).setTimeout(LIFETIME_SECONDS);
    for (const { to, amount } of payable)
      builder.addOperation(Operation.payment({ destination: to, asset: this.#network.usdc, amount }));
    const transaction = builder.build();
    transaction.sign(this.#key);
    const { status, hash } = await settle(transaction, this.#ledger);
    if (status !== "confirmed") throw new Error(`The test payment ${status}.`);
    for (const { resolve } of payable) resolve({ from, hash });
  }

  #watch(left: bigint) {
    if (left >= LOW) return this.#store.clear("faucet");
    const message = `The faucet has ${fromUnits(left)} test USDC left. Add some.`;
    if (this.#store.raise("faucet", message, Math.floor(Date.now() / 1000)))
      this.#log("alarm", { key: "faucet", message });
  }
}
