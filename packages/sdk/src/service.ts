import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { BowrnError, isErrorCode } from "./errors.ts";
import { INVOICE_VERSION, type InvoiceOffer } from "./invoice.ts";
import { parseAmount } from "./money.ts";
import type { Offer } from "./offer.ts";
import { PERMIT_VERSION } from "./permits.ts";
import type { Terms } from "./terms.ts";

const amount = z.string().refine((text) => parseAmount(text) !== undefined);
const address = z.string().refine((text) => StrKey.isValidEd25519PublicKey(text));
const seconds = z.number().int().positive().max(4_000_000_000);
const hash = z.string().regex(/^[0-9a-f]{64}$/);

const termsShape = z.object({
  fee: amount,
  xlmReceived: amount,
  maxLeftUsdc: amount,
  maxLeftXlm: amount,
  idleSeconds: seconds,
  graceSeconds: seconds,
});
const offerId = z.string().min(1).max(100);
const base = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((text) => BigInt(text) < 1n << 63n);
const opening = z.string().max(10_000);
const offerShape = z.object({
  id: offerId,
  kind: z.enum(["open", "restore"]),
  permitVersion: z.number().int(),
  sponsor: address,
  base,
  notBefore: seconds,
  opening,
  terms: termsShape,
});
const statusShape = z.object({
  address,
  state: z.enum(["waiting", "active", "frozen", "closed"]),
  usdc: amount,
  xlm: amount,
  /** ISO time before which a first deposit has to arrive. Missing once the address is active. */
  depositBefore: z.iso.datetime().optional(),
  closesAfter: z.iso.datetime().optional(),
  events: z.array(
    z.object({
      id: z.string(),
      kind: z.enum([
        "address.opened",
        "address.restored",
        "address.activated",
        "address.frozen",
        "address.closed",
      ]),
      hash,
      at: z.iso.datetime(),
    }),
  ),
});
const invoiceOfferShape = z.object({
  id: offerId,
  version: z.number().int(),
  sponsor: address,
  base,
  dueAt: seconds,
  opening,
});
const invoiceShape = z.object({
  address,
  payee: address,
  amount,
  /** What has arrived. It stays after the money went on to the payee. */
  received: amount,
  /** `taken`: its payee closed it with less than the whole amount. `closed`: nothing ever arrived. */
  state: z.enum(["open", "paid", "taken", "closed"]),
  /** Which key of the payee it belongs to. */
  number: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  /** It closes after this if nothing has arrived. */
  dueAt: z.iso.datetime(),
  /** The transaction that paid the payee. */
  hash: hash.optional(),
});
const invoicesShape = z.object({ invoices: z.array(invoiceShape), next: z.number().int().nonnegative() });
const openingsShape = z.object({ openings: z.enum(["accepting", "full", "paused"]) });
const testPaymentShape = z.object({ from: address, hash });
/** `retryAfter` counts seconds from now, so a clock that is wrong here does not matter. */
const failureShape = z.object({
  code: z.string(),
  message: z.string().optional(),
  retryAfter: z.number().int().nonnegative().max(31_536_000).optional(),
});

export type AddressStatus = z.infer<typeof statusShape>;
export type Invoice = z.infer<typeof invoiceShape>;
/** What is asked of the service for an invoice. */
export interface InvoiceWish {
  payee: string;
  address: string;
  /** Which key of the payee the address belongs to. */
  number: number;
  amount: string;
  payWithinSeconds: number;
}
export type Openings = z.infer<typeof openingsShape>["openings"];
export type TestPayment = z.infer<typeof testPaymentShape>;

export interface ServiceOptions {
  url: string;
  /** Extra headers for each request, such as a signed-in user's token. */
  headers?: () => Promise<Record<string, string>>;
}

/** How long to stay in line for an opening. Each one ahead takes about six seconds. */
const LINE_PATIENCE_MS = 180_000;

/** Repeats a request for an offer while others are ahead. */
export async function inLine<T>(ask: () => Promise<T>, onBusy?: () => void): Promise<T> {
  const giveUpAt = Date.now() + LINE_PATIENCE_MS;
  for (;;) {
    try {
      return await ask();
    } catch (error) {
      const isBusy = error instanceof BowrnError && error.code === "busy";
      if (!isBusy || Date.now() >= giveUpAt) throw error;
      onBusy?.();
      await pause(1_000);
    }
  }
}

const TIMEOUT_MS = 20_000;
const ATTEMPTS = 3;

/** The bowrn service over HTTP. Every answer is checked before anything uses it. */
export class Service {
  readonly #url: string;
  readonly #headers: () => Promise<Record<string, string>>;

  constructor({ url, headers = async () => ({}) }: ServiceOptions) {
    this.#url = url.replace(/\/+$/, "");
    this.#headers = headers;
  }

  terms(): Promise<Terms> {
    return this.#request(termsShape, "/v1/terms");
  }

  async openings(): Promise<Openings> {
    return (await this.#request(openingsShape, "/v1/status")).openings;
  }

  offer(forAddress: string, kind: Offer["kind"]): Promise<Offer> {
    return this.#request(offerShape, "/v1/offers", {
      address: forAddress,
      kind,
      permitVersion: PERMIT_VERSION,
    });
  }

  /** Safe to repeat: the same offer always ends in the same address, opened once. */
  accept(offerId: string, forAddress: string, signatures: string[]): Promise<AddressStatus> {
    return this.#request(statusShape, "/v1/addresses", { offerId, address: forAddress, signatures });
  }

  async status(forAddress: string): Promise<AddressStatus> {
    const status = await this.#request(statusShape, `/v1/addresses/${forAddress}`);
    if (status.address !== forAddress)
      throw new BowrnError("unavailable", { detail: "answer for another address" });
    return status;
  }

  invoiceOffer(wish: InvoiceWish): Promise<InvoiceOffer> {
    return this.#request(invoiceOfferShape, "/v1/invoices/offers", { ...wish, version: INVOICE_VERSION });
  }

  /** Safe to repeat, like `accept`. */
  acceptInvoice(accepted: {
    offerId: string;
    address: string;
    signatures: string[];
    approval: string;
  }): Promise<Invoice> {
    return this.#request(invoiceShape, "/v1/invoices", accepted);
  }

  async invoice(ofAddress: string): Promise<Invoice> {
    const invoice = await this.#request(invoiceShape, `/v1/invoices/${ofAddress}`);
    if (invoice.address !== ofAddress)
      throw new BowrnError("unavailable", { detail: "answer for another address" });
    return invoice;
  }

  /** The newest invoices of an address, and the number of its next one. */
  invoices(payee: string): Promise<{ invoices: Invoice[]; next: number }> {
    return this.#request(invoicesShape, `/v1/payees/${payee}`);
  }

  /** Sent once: a repeat would send test money twice. */
  testPayment(toAddress: string): Promise<TestPayment> {
    return this.#request(testPaymentShape, "/v1/test-payments", { address: toAddress }, 1);
  }

  async #request<T>(shape: z.ZodType<T>, path: string, body?: unknown, attempts = ATTEMPTS): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.#once(shape, path, body);
      } catch (error) {
        const lost = error instanceof BowrnError && error.code === "unavailable";
        if (!lost || attempt >= attempts) throw error;
        await pause(2 ** attempt * 200 * (0.5 + Math.random()));
      }
    }
  }

  async #once<T>(shape: z.ZodType<T>, path: string, body: unknown): Promise<T> {
    const headers = {
      ...(await this.#headers()),
      ...(body !== undefined && { "content-type": "application/json" }),
    };
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const request: RequestInit =
      body === undefined
        ? { headers, signal, cache: "no-store" }
        : { method: "POST", headers, signal, body: JSON.stringify(body) };
    let response: Response;
    let data: unknown;
    try {
      response = await fetch(this.#url + path, request);
      data = await response.json();
    } catch (cause) {
      throw new BowrnError("unavailable", { cause });
    }
    if (!response.ok) throw readFailure(response.status, data);
    const parsed = shape.safeParse(data);
    if (!parsed.success)
      throw new BowrnError("unavailable", { detail: "unreadable answer", cause: parsed.error });
    return parsed.data;
  }
}

function readFailure(status: number, data: unknown): BowrnError {
  const failure = failureShape.safeParse(data);
  if (failure.success && isErrorCode(failure.data.code)) {
    const { code, retryAfter } = failure.data;
    return new BowrnError(
      code,
      retryAfter === undefined ? {} : { retryAt: new Date(Date.now() + retryAfter * 1000) },
    );
  }
  return new BowrnError(status === 429 ? "rate_limited" : "unavailable", { detail: `status ${status}` });
}

export const pause = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
