import { BowrnError, pause } from "@bowrn/sdk/protocol";

/** How long the turn of one address lasts. The SDK checks and signs an offer in a second or two. */
const TURN_MS = 8_000;
/** How long one request waits. The SDK gives up on a request after 20 seconds, and keeps its place for the next. */
const WAIT_MS = 15_000;
/** A place nobody came back for is given up. */
const PLACE_LASTS_MS = 60_000;
const LOOK_EVERY_MS = 100;

/**
 * Every opening uses the sponsor's next number, so two offers at the same moment would spoil each other. Addresses
 * therefore take turns, in the order they asked. A turn covers one offer until it is accepted or has gone unused.
 */
export class Line {
  /** When each address was last here, in the order they asked first. */
  readonly #places = new Map<string, number>();
  readonly #present = new Set<string>();
  #turn: { address: string; until: number } | undefined;

  /** Whether this address already has a place, so that asking again is not counted as a new request. */
  has(address: string): boolean {
    return this.#places.has(address);
  }

  /** Ends when it is this address's turn. Throws `busy` when others are still ahead. */
  async wait(address: string, isFree: () => boolean): Promise<void> {
    this.#forgetOld();
    this.#places.set(address, performance.now());
    this.#present.add(address);
    const end = performance.now() + WAIT_MS;
    try {
      while (!(isFree() && this.#isNext(address))) {
        if (performance.now() >= end) throw new BowrnError("busy");
        await pause(LOOK_EVERY_MS);
      }
      this.#places.delete(address);
      this.#turn = { address, until: performance.now() + TURN_MS };
    } finally {
      this.#present.delete(address);
      if (this.#places.has(address)) this.#places.set(address, performance.now());
    }
  }

  /** Ends the turn early, once its offer is used or was never made. */
  leave(address: string) {
    if (this.#turn?.address === address) this.#turn = undefined;
  }

  #isNext(address: string): boolean {
    const isTaken = this.#turn && this.#turn.address !== address && this.#turn.until > performance.now();
    if (isTaken) return false;
    // Only those who are waiting now, because someone who left would hold up everybody.
    for (const next of this.#places.keys()) if (this.#present.has(next)) return next === address;
    return true;
  }

  #forgetOld() {
    const before = performance.now() - PLACE_LASTS_MS;
    for (const [address, seen] of this.#places)
      if (!this.#present.has(address) && seen < before) this.#places.delete(address);
  }
}
