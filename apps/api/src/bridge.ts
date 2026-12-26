import { BowrnError, fromUnits, type Ledger, toUnits } from "@bowrn/sdk/protocol";
import { type Rails, readTransfer, type Transfer } from "./cctp.ts";
import { type Log, reasonOf, short } from "./log.ts";
import type { Arrival, Store } from "./store.ts";

/** Transfers looked after at the same time. */
const MOST = 100;
/** Smaller ones would cost the service more than they bring. In units of 0.000001 USDC. */
const LEAST = 990_000n;
/** A transaction Circle has never heard of is forgotten after this. */
const UNSEEN_SECONDS = 900;
const MOST_WAIT = 60;
/** How long past its time a transaction counts as possibly on its way. */
const LATE_SECONDS = 15;
/** Below this there is not enough XLM for the network. */
const LOW_XLM = toUnits("5");
const READY_LASTS = 15;
const TROUBLE = 5;

export interface ArrivalStatus {
  /** `leaving` until Circle has signed, `landing` until Stellar has it. */
  state: "leaving" | "landing" | "arrived" | "refused";
  /** What arrives, once Circle has said it. */
  amount?: string;
  /** The transaction on Stellar. */
  hash?: string;
}

const now = () => Date.now() / 1000;

/**
 * Finishes transfers of USDC from another chain. The owner's address holds no XLM, so it cannot do that itself.
 * Nobody has to be trusted for it: Circle's message names the receiver, and its contract pays nobody else.
 */
export class Bridge {
  readonly #rails: Rails;
  readonly #ledger: Pick<Ledger, "account">;
  /** The account that pays the network. */
  readonly #payer: string;
  readonly #store: Store;
  readonly #log: Log;
  #ready: { at: number; isReady: boolean } | undefined;

  constructor(parts: {
    rails: Rails;
    ledger: Pick<Ledger, "account">;
    payer: string;
    store: Store;
    log: Log;
  }) {
    this.#rails = parts.rails;
    this.#ledger = parts.ledger;
    this.#payer = parts.payer;
    this.#store = parts.store;
    this.#log = parts.log;
  }

  /** Whether a transfer that starts now can be finished. Asked before any USDC leaves the other chain. */
  async isReady(): Promise<boolean> {
    if (this.#store.openArrivals().length >= MOST) return false;
    if (this.#ready && now() - this.#ready.at < READY_LASTS) return this.#ready.isReady;
    const isReady = await this.#check().catch((error) => {
      this.#log("bridge.unready", { reason: reasonOf(error) });
      return false;
    });
    this.#ready = { at: now(), isReady };
    return isReady;
  }

  async #check() {
    const [payer] = await Promise.all([this.#ledger.account(this.#payer), this.#rails.check()]);
    if (payer && payer.spendableXlm >= LOW_XLM) {
      this.#store.clear("bridge-xlm");
      return true;
    }
    const message = `The account that finishes transfers has ${fromUnits(payer?.spendableXlm ?? 0n)} XLM left.`;
    if (this.#store.raise("bridge-xlm", message, Math.floor(now()))) this.#log("alarm", { message });
    return false;
  }

  isKnown(burn: string): boolean {
    return this.#store.arrival(burn) !== undefined;
  }

  /** Takes a transfer on, or says how far it is. Safe to repeat. */
  follow(burn: string, address: string): ArrivalStatus {
    const known = this.#store.arrival(burn);
    if (!known) {
      if (this.#store.openArrivals().length >= MOST) throw new BowrnError("busy");
      this.#store.addArrival(burn, Math.floor(now()));
      return { state: "leaving" };
    }
    // Only Circle's message says whom it is for. Whoever names someone else's transfer learns nothing.
    if (known.address && known.address !== address) throw new BowrnError("not_found");
    const { state, amount, minted } = known;
    return {
      state: state === "open" ? (minted ? "landing" : "leaving") : state,
      ...(amount && { amount }),
      ...(minted && { hash: minted }),
    };
  }

  /** One round of work on every transfer that is due. */
  async cycle(): Promise<void> {
    const due = this.#store.openArrivals().filter(({ retryAt }) => retryAt <= now());
    // One after the other: they share the sequence number of one account.
    for (const arrival of due) {
      try {
        await this.#advance(arrival);
      } catch (error) {
        const attempts = arrival.attempts + 1;
        const wait = Math.min(MOST_WAIT, 2 ** attempts);
        this.#store.changeArrival(arrival.burn, { attempts, retryAt: Math.floor(now() + wait) });
        this.#log("arrival.delayed", { burn: arrival.burn, attempts, reason: reasonOf(error) });
        if (attempts === TROUBLE)
          this.#store.raise(
            `arrival-${arrival.burn}`,
            `A transfer is stuck: ${reasonOf(error)}`,
            Math.floor(now()),
          );
      }
    }
  }

  async #advance(arrival: Arrival) {
    const { burn, minted, expiresAt } = arrival;
    if (minted) {
      const outcome = await this.#outcome(minted, expiresAt ?? 0);
      if (outcome === "applied") return this.#finish(arrival, "arrived");
      if (outcome === "unclear") return;
      // It can never be applied now, so another one may take its place.
      this.#store.changeArrival(burn, { minted: undefined, expiresAt: undefined });
      // Each try costs a fee, so the next one waits longer.
      throw new Error("Stellar did not take the transfer.");
    }

    const { isSeen, signed } = await this.#rails.attested(burn);
    if (!signed) return this.#waitForCircle(arrival, isSeen);
    let transfer: Transfer;
    try {
      transfer = readTransfer(signed.message);
      if (transfer.amount < LEAST) throw new Error("too small");
      if (!this.#store.loanOf(transfer.to)) throw new Error("not for an address opened here");
    } catch (error) {
      this.#log("arrival.refused", { burn, reason: reasonOf(error) });
      return this.#finish(arrival, "refused");
    }
    // Stellar has one more decimal place than Circle.
    this.#store.changeArrival(burn, { address: transfer.to, amount: fromUnits(transfer.amount * 10n) });
    if (await this.#rails.isUsed(transfer.nonce)) return this.#finish(arrival, "arrived");

    const { hash, xdr, expiresAt: until } = await this.#rails.prepare(signed);
    // Saved before it is sent. After a crash it is looked up first, and never replaced while it could still be applied.
    this.#store.changeArrival(burn, { minted: hash, expiresAt: until });
    this.#log("arrival.sent", { address: short(transfer.to), hash });
    await this.#rails.send(xdr);
  }

  async #outcome(hash: string, expiresAt: number): Promise<"applied" | "failed" | "unclear"> {
    const outcome = await this.#rails.outcome(hash);
    if (outcome !== "missing") return outcome;
    return now() > expiresAt + LATE_SECONDS ? "failed" : "unclear";
  }

  #waitForCircle({ burn, createdAt }: Arrival, isSeen: boolean) {
    const age = now() - createdAt;
    if (!isSeen && age > UNSEEN_SECONDS) return this.#store.forgetArrival(burn);
    // Most are signed within seconds. The others take about 20 minutes, and need no hurry.
    const wait = Math.min(MOST_WAIT, age / (isSeen ? 20 : 3));
    this.#store.changeArrival(burn, { retryAt: Math.floor(now() + wait) });
  }

  #finish({ burn }: Arrival, state: "arrived" | "refused") {
    this.#store.changeArrival(burn, { state });
    this.#store.clear(`arrival-${burn}`);
  }
}
