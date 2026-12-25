import { toUnits } from "./money.ts";

/** What the owner of an address agrees to before it opens. Amounts are decimal text with up to seven places. */
export interface Terms {
  /** USDC taken once, from the first deposit. */
  fee: string;
  /** XLM the address receives in the same transaction. 1.5 of it stays locked as its own reserve. */
  xlmReceived: string;
  /** Most USDC an unused address can lose to bowrn when it closes. */
  maxLeftUsdc: string;
  /** Most XLM an unused address can lose to bowrn when it closes. Anything above is set aside for its owner. */
  maxLeftXlm: string;
  /** Seconds without use before the address is paused. */
  idleSeconds: number;
  /** Seconds between the pause and the closing. */
  graceSeconds: number;
}

/** The worst terms a program accepts on its owner's behalf. */
export interface Limits {
  maxFee: string;
  maxLeftUsdc: string;
  maxLeftXlm: string;
  minXlmReceived: string;
  minIdleSeconds: number;
}

/** A person accepts exact terms. A program sets limits. */
export type Consent = { terms: Terms; limits?: never } | { limits: Limits; terms?: never };

export function sameTerms(a: Terms, b: Terms): boolean {
  return (
    toUnits(a.fee) === toUnits(b.fee) &&
    toUnits(a.xlmReceived) === toUnits(b.xlmReceived) &&
    toUnits(a.maxLeftUsdc) === toUnits(b.maxLeftUsdc) &&
    toUnits(a.maxLeftXlm) === toUnits(b.maxLeftXlm) &&
    a.idleSeconds === b.idleSeconds &&
    a.graceSeconds === b.graceSeconds
  );
}

export function withinLimits(terms: Terms, limits: Limits): boolean {
  return (
    toUnits(terms.fee) <= toUnits(limits.maxFee) &&
    toUnits(terms.maxLeftUsdc) <= toUnits(limits.maxLeftUsdc) &&
    toUnits(terms.maxLeftXlm) <= toUnits(limits.maxLeftXlm) &&
    toUnits(terms.xlmReceived) >= toUnits(limits.minXlmReceived) &&
    terms.idleSeconds >= limits.minIdleSeconds
  );
}
