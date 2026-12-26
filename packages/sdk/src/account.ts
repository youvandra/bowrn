import { BowrnError } from "./errors.ts";
import type { Ledger } from "./ledger.ts";
import type { Network } from "./network.ts";
import { buildPayment, hashOf, type Payment, type PaymentRequest, readPayment } from "./payment.ts";
import { type AddressStatus, pause, type Service } from "./service.ts";
import { settle } from "./settle.ts";
import { type Signer, signTransaction } from "./signer.ts";

/** A signed payment that has not been sent. Save `xdr` first, and a crash cannot lose track of it. */
export interface PreparedPayment {
  hash: string;
  xdr: string;
  submit(): Promise<Payment>;
}

export interface WaitOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

const POLL_MS = 2_000;

/** One open address. Paying talks to Stellar directly, so it works while the bowrn service is down. */
export class Account {
  readonly address: string;
  readonly #signer: Signer;
  readonly #network: Network;
  readonly #ledger: Ledger;
  readonly #service: Service;
  #lastPayment: Promise<unknown> = Promise.resolve();

  constructor(parts: { signer: Signer; network: Network; ledger: Ledger; service: Service }) {
    this.address = parts.signer.address;
    this.#signer = parts.signer;
    this.#network = parts.network;
    this.#ledger = parts.ledger;
    this.#service = parts.service;
  }

  status(): Promise<AddressStatus> {
    return this.#service.status(this.address);
  }

  /** Resolves once the first deposit has arrived and the address holds its own reserve. */
  async waitUntilActive({ timeoutMs = 600_000, signal }: WaitOptions = {}): Promise<AddressStatus> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      signal?.throwIfAborted();
      const status = await this.status().catch((error: unknown) => {
        if (error instanceof BowrnError && error.retryable) return undefined;
        throw error;
      });
      if (status?.state === "active") return status;
      if (status && status.state !== "waiting") {
        throw new BowrnError("not_active", { detail: `the address is ${status.state}` });
      }
      await pause(Math.min(POLL_MS, Math.max(0, end - Date.now())));
    }
    throw new BowrnError("timeout");
  }

  /** Sends USDC and waits for a final answer. Calls made at the same time are sent one after another. */
  pay(request: PaymentRequest): Promise<Payment> {
    return this.#inTurn(async () => settle(await this.#sign(request), this.#ledger));
  }

  /** Throws the reason if this payment could not be sent now. Signs nothing. */
  async checkPayment(request: PaymentRequest): Promise<void> {
    await buildPayment(this.address, request, this.#network, this.#ledger);
  }

  /** Submit it before preparing the next one: two prepared together would share a sequence number. */
  async preparePayment(request: PaymentRequest): Promise<PreparedPayment> {
    const transaction = await this.#sign(request);
    return {
      hash: hashOf(transaction),
      xdr: transaction.toXDR(),
      submit: () => this.#inTurn(() => settle(transaction, this.#ledger)),
    };
  }

  /** Finds out what became of a payment saved with `preparePayment`, sending the same one again if needed. */
  async resumePayment(xdr: string): Promise<Payment> {
    const transaction = readPayment(xdr, this.address, this.#network);
    return this.#inTurn(() => settle(transaction, this.#ledger));
  }

  async #sign(request: PaymentRequest) {
    const transaction = await buildPayment(this.address, request, this.#network, this.#ledger);
    await signTransaction(this.#signer, transaction);
    return transaction;
  }

  #inTurn<T>(job: () => Promise<T>): Promise<T> {
    const result = this.#lastPayment.then(job, job);
    this.#lastPayment = result.catch(() => undefined);
    return result;
  }
}
