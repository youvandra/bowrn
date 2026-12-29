import { toBase64 } from "./bytes.ts";
import { BowrnError } from "./errors.ts";
import { approvalOf, buildInvoiceClosing, checkInvoiceOffer, invoiceSigner, isAmount } from "./invoice.ts";
import type { Ledger } from "./ledger.ts";
import { fromUnits, parseAmount } from "./money.ts";
import type { Network } from "./network.ts";
import { buildPayment, hashOf, type Payment, type PaymentRequest, readPayment } from "./payment.ts";
import { type AddressStatus, type Invoice, inLine, pause, type Service } from "./service.ts";
import { settle } from "./settle.ts";
import { attachSignature, type Signer, signTransaction } from "./signer.ts";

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

export interface InvoiceRequest {
  /** USDC as decimal text, at least 0.01. It takes this much and refuses more. */
  amount: string;
  /** How long it waits for a payment. A week if left out, and 30 days at most. */
  payWithinSeconds?: number;
  /** Runs when others are ahead. */
  onBusy?: () => void;
}

const WEEK = 604_800;
const INVOICE_ATTEMPTS = 5;
/** How many keys are tried for an invoice while the service cannot say which one it is. */
const NUMBERS_TRIED = 100;
const POLL_MS = 2_000;

/** One open address. Paying talks to Stellar directly, so it works while the bowrn service is down. */
export class Account {
  readonly address: string;
  readonly #signer: Signer;
  readonly #network: Network;
  readonly #ledger: Ledger;
  readonly #service: Service;
  readonly #sponsor: string;
  #lastPayment: Promise<unknown> = Promise.resolve();

  constructor(parts: {
    signer: Signer;
    network: Network;
    ledger: Ledger;
    service: Service;
    sponsor: string;
  }) {
    this.address = parts.signer.address;
    this.#signer = parts.signer;
    this.#network = parts.network;
    this.#ledger = parts.ledger;
    this.#service = parts.service;
    this.#sponsor = parts.sponsor;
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

  /**
   * Opens an address for one payment. It needs no memo, refuses more than the amount, and passes the money on to this
   * address by itself. If nothing arrives in time it closes.
   */
  async createInvoice({ amount, payWithinSeconds = WEEK, onBusy }: InvoiceRequest): Promise<Invoice> {
    const units = parseAmount(amount);
    if (!isAmount(units)) throw new BowrnError("bad_amount");
    const asked = { payee: this.address, amount: fromUnits(units), payWithinSeconds };
    let { next } = await this.#service.invoices(this.address);
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#openInvoice(asked, next, onBusy);
      } catch (error) {
        const code = error instanceof BowrnError ? error.code : undefined;
        // Nothing was opened in either case. Another window can have used this number a moment ago.
        if ((code !== "stale_offer" && code !== "address_exists") || attempt >= INVOICE_ATTEMPTS) throw error;
        if (code === "address_exists") next++;
      }
    }
  }

  async #openInvoice(
    asked: { payee: string; amount: string; payWithinSeconds: number },
    number: number,
    onBusy: (() => void) | undefined,
  ): Promise<Invoice> {
    const key = await invoiceSigner(this.#signer, number, this.#network);
    const { address } = key;
    const offer = await inLine(() => this.#service.invoiceOffer({ ...asked, address, number }), onBusy);
    const context = {
      ...asked,
      address,
      sponsor: this.#sponsor,
      network: this.#network,
      ledger: this.#ledger,
    };
    const transactions = await checkInvoiceOffer(offer, context);
    const signatures: string[] = [];
    for (const transaction of transactions) signatures.push(await signTransaction(key, transaction));
    const [opening] = transactions;
    if (!opening) throw new BowrnError("bad_offer");
    const approval = toBase64(await this.#signer.sign(approvalOf(opening)));
    return this.#service.acceptInvoice({ offerId: offer.id, address, signatures, approval });
  }

  /** The newest invoices of this address. */
  async invoices(): Promise<Invoice[]> {
    return (await this.#service.invoices(this.address)).invoices;
  }

  /**
   * Closes an invoice early and takes what has arrived on it, or nothing. It is sent to Stellar directly and paid with
   * the XLM of this address, so it works while the bowrn service is down.
   */
  async closeInvoice(address: string): Promise<Payment> {
    const key = await this.#keyOf(address);
    return this.#inTurn(async () => {
      const { inner, wrap } = await buildInvoiceClosing(address, this.address, this.#network, this.#ledger);
      await signTransaction(key, inner);
      const envelope = wrap();
      const signature = toBase64(await this.#signer.sign(envelope.hash()));
      if (!attachSignature(envelope, this.address, signature)) throw new BowrnError("bad_signature");
      return settle(inner, this.#ledger, { envelope });
    });
  }

  async #keyOf(address: string): Promise<Signer> {
    const known = await this.#service.invoice(address).catch((error: unknown) => {
      if (error instanceof BowrnError && error.retryable) return undefined;
      throw error;
    });
    const [first, end] = known ? [known.number, known.number + 1] : [0, NUMBERS_TRIED];
    for (let number = first; number < end; number++) {
      const key = await invoiceSigner(this.#signer, number, this.#network);
      if (key.address === address) return key;
    }
    throw new BowrnError("not_allowed");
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
