import { BowrnError, type LedgerAccount, MAINNET, toUnits } from "@bowrn/sdk/protocol";
import { costOfXlm } from "./chain.ts";
import type { Config } from "./config.ts";
import { type Log, reasonOf } from "./log.ts";
import type { Store } from "./store.ts";

const DAY = 86_400;
const PRICE_EVERY = 300;
const PRICE_LASTS = 600;
const OPENING_RESERVE = 15_000_000n;

export type Availability = "accepting" | "full" | "paused";

/** Decides whether a new address may open. Addresses that are open never depend on it. */
export class Gate {
  readonly #config: Config;
  readonly #store: Store;
  readonly #log: Log;
  /** The sponsor as last read from the ledger. */
  sponsor: LedgerAccount | undefined;
  readonly #canCopy: () => boolean;
  #cost: { usdc: number; at: number } | undefined;
  #triedAt = Number.NEGATIVE_INFINITY;

  constructor(config: Config, store: Store, log: Log, canCopy: () => boolean) {
    this.#canCopy = canCopy;
    this.#config = config;
    this.#store = store;
    this.#log = log;
  }

  /** Reads the price of XLM when the last reading gets old. */
  async refreshPrice(now: number) {
    if (this.#config.maxCost === undefined || now - this.#triedAt < PRICE_EVERY) return;
    this.#triedAt = now;
    try {
      const market = { ...MAINNET, horizon: this.#config.priceHorizon };
      const usdc = await costOfXlm(Number(this.#config.terms.xlmReceived), market);
      if (usdc !== undefined) this.#cost = { usdc, at: now };
    } catch (error) {
      this.#log("price.unreadable", { reason: reasonOf(error) });
    }
  }

  availability(now: number): Availability {
    const isStopped = this.#store.meta("stopped") === "yes";
    if (isStopped || !this.#canCopy() || !this.#isAffordable(now) || !this.#isFunded()) return "paused";
    const { open, recent } = this.#store.places(now - DAY);
    return open >= this.#config.maxOpen || recent >= this.#config.maxPerDay ? "full" : "accepting";
  }

  require(now: number) {
    const availability = this.availability(now);
    if (availability !== "accepting") {
      throw new BowrnError(availability === "full" ? "capacity_full" : "paused");
    }
  }

  /** Without a recent price nothing opens: a price nobody can read may be a bad one. */
  #isAffordable(now: number): boolean {
    if (this.#config.maxCost === undefined) return true;
    if (!this.#cost || now - this.#cost.at > PRICE_LASTS) return false;
    return this.#cost.usdc <= Number(this.#config.maxCost);
  }

  #isFunded(): boolean {
    const needed = toUnits(this.#config.xlmFloor) + OPENING_RESERVE;
    return this.sponsor !== undefined && this.sponsor.spendableXlm >= needed;
  }
}
