import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Account, type Keypair, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { BowrnError } from "../../src/errors.ts";
import type { Ledger, Submission } from "../../src/ledger.ts";
import { fromUnits, toUnits } from "../../src/money.ts";
import type { Network } from "../../src/network.ts";
import type { Offer } from "../../src/offer.ts";
import { buildOpening, type OpeningKind } from "../../src/opening.ts";
import { buildPayment, hashOf } from "../../src/payment.ts";
import { baseForLedger, buildPermits, ledgerOfBase, PERMIT_VERSION, type Permit } from "../../src/permits.ts";
import { type AddressStatus, pause } from "../../src/service.ts";
import { settle } from "../../src/settle.ts";
import { attachSignature } from "../../src/signer.ts";
import type { Terms } from "../../src/terms.ts";

interface Seat {
  offer: Offer;
  state: AddressStatus["state"];
  permits: Permit[];
  /** Position of the last permit used. Everything up to it is dead. */
  used: number;
  events: AddressStatus["events"];
}

/** The union of what the routes read. The client under test is trusted to send it. */
interface Input {
  address: string;
  kind: OpeningKind;
  offerId: string;
  signatures: string[];
}

export type Route = "terms" | "offers" | "accept" | "status" | "test-payments";
type EventKind = AddressStatus["events"][number]["kind"];

export interface TestServiceOptions {
  sponsor: Keypair;
  ledger: Ledger;
  network: Network;
  terms: Terms;
  /** Ledgers between an offer and its end. */
  ledgersAhead?: number;
}

const RETRY_MS = 1_000;
const RETRIES = 40;
/** The network says these before it uses a permit up, so the same one can be sent again. */
const TOO_SOON = /too_early|minseq_age/;

/** A small bowrn service over real HTTP, for tests. It keeps everything in memory and can lose or alter answers. */
export class TestService {
  /** Answers to lose, per route: before the work is done, or after it. */
  readonly losses: { route: Route; when: "before" | "after" }[] = [];
  readonly calls: Route[] = [];
  /** Changes an offer the way a hostile service would. */
  tamper: (offer: Offer) => Offer = (offer) => offer;
  /** Openings that reached the ledger. */
  opened = 0;
  readonly #options: Required<TestServiceOptions>;
  readonly #offers = new Map<string, { offer: Offer; address: string }>();
  readonly #seats = new Map<string, Seat>();
  readonly #server: Server;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(options: TestServiceOptions) {
    this.#options = { ledgersAhead: 6, ...options };
    this.#server = createServer((request, response) => void this.#answer(request, response));
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async stop() {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  /** Pauses an unused address. */
  freeze(address: string) {
    return this.#inTurn(() => this.#use(address, "freeze", "frozen", "address.frozen"));
  }

  /** Closes a paused address: tops USDC up to the exact amount the permit takes, then uses it. */
  close(address: string) {
    return this.#inTurn(async () => {
      const { ledger, terms } = this.#options;
      const balance = (await ledger.account(address))?.usdc?.balance ?? 0n;
      const missing = toUnits(terms.maxLeftUsdc) - balance;
      if (missing > 0n) await this.#send(address, fromUnits(missing));
      // Stellar refuses to merge an account whose number is not behind the current ledger, and uses the permit up.
      const base = this.#seats.get(address)?.offer.base ?? "0";
      while ((await ledger.latest()).sequence <= ledgerOfBase(base)) await pause(RETRY_MS);
      return this.#use(address, "close", "closed", "address.closed");
    });
  }

  async #answer(request: IncomingMessage, response: ServerResponse) {
    const route = routeOf(request);
    this.calls.push(route);
    const planned = this.losses.findIndex((loss) => loss.route === route);
    const [loss] = planned < 0 ? [] : this.losses.splice(planned, 1);
    if (loss?.when === "before") return request.socket.destroy();
    let status = 200;
    let body: unknown;
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const input = JSON.parse(Buffer.concat(chunks).toString() || "{}") as Input;
      body = await this.#inTurn(() => this.#handle(route, request, input));
    } catch (error) {
      status = error instanceof BowrnError ? 409 : 500;
      body = { code: error instanceof BowrnError ? error.code : "internal", message: String(error) };
    }
    if (loss) return request.socket.destroy();
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  }

  #handle(route: Route, request: IncomingMessage, input: Input): Promise<unknown> | unknown {
    if (route === "terms") return this.#options.terms;
    if (route === "offers") return this.#offer(input.address, input.kind);
    if (route === "accept") return this.#accept(input.offerId, input.signatures);
    if (route === "test-payments") return this.#testPayment(input.address);
    return this.#status(request.url?.split("/").at(-1) ?? "");
  }

  async #offer(address: string, kind: OpeningKind): Promise<Offer> {
    const { sponsor, ledger, network, terms, ledgersAhead } = this.#options;
    const from = kind === "open" ? sponsor.publicKey() : address;
    const [{ sequence }, account] = await Promise.all([ledger.latest(), ledger.account(from)]);
    if (!account) throw new BowrnError("not_found");
    const base = baseForLedger(sequence + ledgersAhead);
    const source = new Account(from, account.sequence);
    const offer = this.tamper({
      id: crypto.randomUUID(),
      kind,
      permitVersion: PERMIT_VERSION,
      sponsor: sponsor.publicKey(),
      base,
      notBefore: Math.floor(Date.now() / 1000) + terms.idleSeconds,
      opening: buildOpening(kind, { address, base, source, feePerOperation: "1000" }, network).toXDR(),
      terms,
    });
    this.#offers.set(offer.id, { offer, address });
    return offer;
  }

  async #accept(offerId: string, signatures: string[]): Promise<AddressStatus> {
    const { sponsor, network } = this.#options;
    const known = this.#offers.get(offerId);
    if (!known) throw new BowrnError("stale_offer");
    const { offer, address } = known;
    if (this.#seats.get(address)?.offer.id === offerId) return this.#status(address);

    const opening = TransactionBuilder.fromXDR(offer.opening, network.passphrase) as Transaction;
    const permits = buildPermits({ ...offer, address }, network);
    const signed = [opening, ...permits.map(({ transaction }) => transaction)].every((transaction, index) =>
      attachSignature(transaction, address, signatures[index] ?? ""),
    );
    if (!signed) throw new BowrnError("bad_signature");

    if (offer.kind === "open") opening.sign(sponsor);
    const { outcome } = await this.#submit(opening, offer.kind === "restore");
    if (outcome !== "applied") throw new BowrnError("stale_offer");
    this.opened++;
    const events = this.#seats.get(address)?.events ?? [];
    this.#seats.set(address, { offer, state: "waiting", permits, used: -1, events });
    this.#record(address, offer.kind === "open" ? "address.opened" : "address.restored", opening);
    return this.#status(address);
  }

  async #status(address: string): Promise<AddressStatus> {
    const seat = this.#seats.get(address);
    if (!seat) throw new BowrnError("not_found");
    const { ledger, terms } = this.#options;
    let account = await ledger.account(address);
    const paid = (account?.usdc?.balance ?? 0n) >= toUnits(terms.fee);
    if (paid && (seat.state === "waiting" || seat.state === "frozen")) {
      await this.#use(address, "repay", "active", "address.activated");
      account = await ledger.account(address);
    }
    return {
      address,
      state: seat.state,
      usdc: fromUnits(account?.usdc?.balance ?? 0n),
      xlm: fromUnits(account?.xlm ?? 0n),
      events: seat.events,
    };
  }

  async #testPayment(address: string) {
    return { from: this.#options.sponsor.publicKey(), hash: await this.#send(address, "5") };
  }

  async #send(to: string, amount: string): Promise<string> {
    const { sponsor, ledger, network } = this.#options;
    const payment = await buildPayment(sponsor.publicKey(), { to, amount }, network, ledger);
    payment.sign(sponsor);
    const { hash, status } = await settle(payment, ledger);
    if (status !== "confirmed") throw new Error(`The sponsor's payment ended as ${status}.`);
    return hash;
  }

  /** Uses the next living permit of a kind. */
  async #use(address: string, kind: Permit["kind"], state: Seat["state"], event: EventKind) {
    const seat = this.#seats.get(address);
    if (!seat) throw new Error("No such address.");
    const position = seat.permits.findIndex((permit, index) => index > seat.used && permit.kind === kind);
    const permit = seat.permits[position];
    if (!permit) throw new Error(`No ${kind} permit is left.`);
    if (kind === "repay") permit.transaction.sign(this.#options.sponsor);
    const result = await this.#submit(permit.transaction, true);
    if (result.outcome !== "rejected") seat.used = position;
    if (result.outcome !== "applied") return result;
    seat.state = state;
    this.#record(address, event, permit.transaction);
    return result;
  }

  /** Sends the same bytes until the ledger answers. */
  async #submit(transaction: Transaction, sponsorPays: boolean): Promise<Submission> {
    const { sponsor, ledger, network } = this.#options;
    let outer: Parameters<Ledger["submit"]>[0] = transaction;
    if (sponsorPays) {
      outer = TransactionBuilder.buildFeeBumpTransaction(sponsor, "2000", transaction, network.passphrase);
      outer.sign(sponsor);
    }
    let result: Submission = { outcome: "unknown" };
    for (let attempt = 0; attempt < RETRIES; attempt++) {
      const found = await ledger.transaction(hashOf(transaction));
      if (found) return found.successful ? { outcome: "applied" } : { outcome: "failed", codes: [] };
      result = await ledger.submit(outer);
      const again = "codes" in result ? TOO_SOON.test(result.codes.join()) : result.outcome === "unknown";
      if (!again) return result;
      await pause(RETRY_MS);
    }
    return result;
  }

  #record(address: string, kind: EventKind, transaction: Transaction) {
    const event = { id: crypto.randomUUID(), kind, hash: hashOf(transaction), at: new Date().toISOString() };
    this.#seats.get(address)?.events.push(event);
  }

  /** One job at a time, because every job uses the sponsor's sequence number. */
  #inTurn<T>(job: () => Promise<T> | T): Promise<T> {
    const result = this.#queue.then(job, job);
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

function routeOf({ method, url = "" }: IncomingMessage): Route {
  if (url === "/v1/terms") return "terms";
  if (url === "/v1/offers") return "offers";
  if (url === "/v1/test-payments") return "test-payments";
  return method === "POST" ? "accept" : "status";
}
