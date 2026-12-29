import type { Transaction } from "@stellar/stellar-sdk";
import { BowrnError } from "./errors.ts";
import { type Ledger, MAX_FEE } from "./ledger.ts";
import type { Network } from "./network.ts";
import { type OpeningKind, readOpening } from "./opening.ts";
import { buildPermits, ledgerOfBase, PERMIT_VERSION } from "./permits.ts";
import { type Consent, sameTerms, type Terms, withinLimits } from "./terms.ts";

/** What the service proposes. Nothing in it is trusted: see `checkOffer`. */
export interface Offer {
  id: string;
  kind: OpeningKind;
  permitVersion: number;
  sponsor: string;
  base: string;
  notBefore: number;
  /** The opening transaction, unsigned. */
  opening: string;
  terms: Terms;
}

/** Furthest ahead the starting ledger may be, about five minutes. */
const MAX_LEDGERS_AHEAD = 60;
const CLOCK_TOLERANCE_SECONDS = 300;
const LOW_BITS = (1n << 32n) - 1n;

export interface OfferContext {
  address: string;
  /** The sponsor this client was configured with. An offer cannot introduce another one. */
  sponsor: string;
  consent: Consent;
  network: Network;
  ledger: Ledger;
  now?: number;
}

/**
 * Returns the transactions to sign, all built here. A bad starting number could lock the address for good, so it is
 * compared with the ledger as this client sees it.
 */
export async function checkOffer(offer: Offer, context: OfferContext): Promise<Transaction[]> {
  const { address, sponsor, consent, network, ledger, now = Date.now() / 1000 } = context;
  if (offer.permitVersion !== PERMIT_VERSION) throw new BowrnError("sdk_outdated");
  checkConsent(offer.terms, consent);
  if (offer.sponsor !== sponsor) throw new BowrnError("bad_offer", { detail: "unknown sponsor" });

  const [latest, account] = await Promise.all([ledger.latest(), ledger.account(address)]);
  checkBase(offer.base, latest.sequence);
  checkDate(offer.notBefore, now + offer.terms.idleSeconds);
  if ((offer.kind === "restore") !== (account !== undefined)) {
    throw new BowrnError(account ? "address_exists" : "bad_offer");
  }
  // On an active address the new permits could only do harm: the last of them closes it and takes its XLM.
  if (account?.sponsoredEntries === 0) {
    throw new BowrnError("bad_offer", { detail: "the address is already active" });
  }

  const expected = { address, sponsor, base: offer.base, ...(account && { sequence: account.sequence }) };
  const opening = readOpening(offer.kind, offer.opening, expected, network);
  if (!opening) throw new BowrnError("bad_offer", { detail: "opening transaction" });
  // A restore is sent by the address itself, so its network fee could burn the XLM on it.
  if (Number(opening.fee) > MAX_FEE * opening.operations.length)
    throw new BowrnError("bad_offer", { detail: "network fee" });
  return [opening, ...buildPermits({ ...offer, address }, network).map(({ transaction }) => transaction)];
}

/** A starting number belongs to a ledger that comes soon. */
export function checkBase(base: string, latest: number) {
  const ahead = ledgerOfBase(base) - latest;
  if ((BigInt(base) & LOW_BITS) !== 0n || ahead > MAX_LEDGERS_AHEAD) {
    throw new BowrnError("bad_offer", { detail: "starting number" });
  }
  // Its ledger went by while this client was asking, so the network would refuse the opening.
  if (ahead < 1) throw new BowrnError("stale_offer");
}

export function checkDate(offered: number, expected: number) {
  if (Math.abs(offered - expected) > CLOCK_TOLERANCE_SECONDS) {
    throw new BowrnError("bad_offer", { detail: "closing date" });
  }
}

function checkConsent(offered: Terms, { terms, limits }: Consent) {
  if (terms && !sameTerms(offered, terms)) throw new BowrnError("terms_changed");
  if (limits && !withinLimits(offered, limits)) throw new BowrnError("terms_over_limit");
}
