import { BowrnError, buildPayment, type Ledger, type Network, settle } from "@bowrn/sdk/protocol";
import type { Keypair } from "@stellar/stellar-sdk";

const AMOUNT = "5";

export interface TestPayment {
  from: string;
  hash: string;
}

/** Sends test USDC from an account of its own, the way an exchange sends a withdrawal. */
export class Faucet {
  readonly #key: Keypair;
  readonly #network: Network;
  readonly #ledger: Ledger;
  #last: Promise<unknown> = Promise.resolve();

  constructor(key: Keypair, network: Network, ledger: Ledger) {
    this.#key = key;
    this.#network = network;
    this.#ledger = ledger;
  }

  send(to: string): Promise<TestPayment> {
    const result = this.#last.then(() => this.#send(to));
    this.#last = result.catch(() => undefined);
    return result;
  }

  async #send(to: string): Promise<TestPayment> {
    const from = this.#key.publicKey();
    const payment = await buildPayment(from, { to, amount: AMOUNT }, this.#network, this.#ledger);
    payment.sign(this.#key);
    const { status, hash } = await settle(payment, this.#ledger);
    if (status !== "confirmed") throw new BowrnError("unavailable", { detail: `test payment ${status}` });
    return { from, hash };
  }
}
