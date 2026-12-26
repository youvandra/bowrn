import { Account } from "./account.ts";
import { BowrnError } from "./errors.ts";
import { horizonLedger, type Ledger } from "./ledger.ts";
import { type Network, TESTNET } from "./network.ts";
import { checkOffer, type Offer } from "./offer.ts";
import {
  type AddressStatus,
  type Openings,
  pause,
  Service,
  type ServiceOptions,
  type TestPayment,
} from "./service.ts";
import { type Signer, signTransaction } from "./signer.ts";
import type { Consent, Terms } from "./terms.ts";

export interface BowrnOptions extends ServiceOptions {
  /** The account that covers reserves. Fixed here, so a hostile service cannot name another. */
  sponsor: string;
  network?: Network;
  /** Replaces Horizon, for tests or another provider. */
  ledger?: Ledger;
}

export type OpenRequest = Consent & {
  signer: Signer;
  /** Runs once everything is signed and the service starts its part. */
  onSigned?: () => void;
  /** Runs when others are ahead. Addresses open one at a time, and this one keeps its place in the line. */
  onBusy?: () => void;
};

const OFFER_ATTEMPTS = 4;
/** How long to stay in line for an opening. Each one ahead takes about six seconds. */
const LINE_PATIENCE_MS = 180_000;

export class Bowrn {
  readonly #service: Service;
  readonly #sponsor: string;
  readonly #network: Network;
  readonly #ledger: Ledger;

  constructor({ sponsor, network = TESTNET, ledger, ...service }: BowrnOptions) {
    this.#service = new Service(service);
    this.#sponsor = sponsor;
    this.#network = network;
    this.#ledger = ledger ?? horizonLedger(network);
  }

  terms(): Promise<Terms> {
    return this.#service.terms();
  }

  /** Whether new addresses can open now. Existing addresses work either way. */
  openings(): Promise<Openings> {
    return this.#service.openings();
  }

  /**
   * Opens the signer's address, or returns it if bowrn already did: running a program twice opens one address.
   * An address that closed is opened again under the consent given here.
   */
  async open(request: OpenRequest): Promise<Account> {
    const known = await this.#find(request.signer.address);
    if (!known || known.state === "closed") await this.#agree("open", request);
    return this.#account(request.signer);
  }

  /** Returns an address bowrn opened earlier. Signs nothing. */
  async connect({ signer }: { signer: Signer }): Promise<Account> {
    if (!(await this.#find(signer.address))) throw new BowrnError("not_found");
    return this.#account(signer);
  }

  /** The same without asking the service, so a program that knows its address can pay while the service is down. */
  account({ signer }: { signer: Signer }): Account {
    return this.#account(signer);
  }

  /** Lifts the pause on an unused address and starts its idle time again, under the consent given here. */
  async restore(request: OpenRequest): Promise<Account> {
    await this.#agree("restore", request);
    return this.#account(request.signer);
  }

  /** Testnet only: has the service send test USDC to an address. */
  sendTestUsdc(address: string): Promise<TestPayment> {
    return this.#service.testPayment(address);
  }

  /** Asks for an offer, and stays in line while others are ahead. */
  async #offer(kind: Offer["kind"], address: string, onBusy?: () => void): Promise<Offer> {
    const giveUpAt = Date.now() + LINE_PATIENCE_MS;
    for (;;) {
      try {
        return await this.#service.offer(address, kind);
      } catch (error) {
        const isBusy = error instanceof BowrnError && error.code === "busy";
        if (!isBusy || Date.now() >= giveUpAt) throw error;
        onBusy?.();
        await pause(1_000);
      }
    }
  }

  async #agree(kind: Offer["kind"], { signer, onSigned, onBusy, ...consent }: OpenRequest): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        const offer = await this.#offer(kind, signer.address, onBusy);
        if (offer.kind !== kind) throw new BowrnError("bad_offer", { detail: "another kind of offer" });
        const transactions = await checkOffer(offer, {
          address: signer.address,
          sponsor: this.#sponsor,
          consent,
          network: this.#network,
          ledger: this.#ledger,
        });
        const signatures: string[] = [];
        for (const transaction of transactions) signatures.push(await signTransaction(signer, transaction));
        onSigned?.();
        await this.#service.accept(offer.id, signer.address, signatures);
        return;
      } catch (error) {
        // Nothing was opened with a stale offer, so asking again is safe.
        const stale = error instanceof BowrnError && error.code === "stale_offer";
        if (!stale || attempt >= OFFER_ATTEMPTS) throw error;
      }
    }
  }

  async #find(address: string): Promise<AddressStatus | undefined> {
    try {
      return await this.#service.status(address);
    } catch (error) {
      if (error instanceof BowrnError && error.code === "not_found") return undefined;
      throw error;
    }
  }

  #account(signer: Signer): Account {
    return new Account({ signer, network: this.#network, ledger: this.#ledger, service: this.#service });
  }
}
