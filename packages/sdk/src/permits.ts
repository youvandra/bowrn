import { Account, Asset, Operation, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { Network } from "./network.ts";
import type { Terms } from "./terms.ts";

/** Changes whenever a permit is built differently. The client and the service must build identical bytes. */
export const PERMIT_VERSION = 2;

/** What every permit depends on. */
export interface PermitInputs {
  address: string;
  sponsor: string;
  /** Sequence number the address starts from. Chosen before the address exists, so permits can be signed first. */
  base: string;
  /** Unix time before which an unused address can be neither paused nor closed. */
  notBefore: number;
  terms: Terms;
}

/**
 * Each permit works once, even when it fails, and using one kills every permit before it. The order therefore
 * leaves a repayment after each freeze: a deposit that lands just before a freeze can still be settled. The last
 * handover comes after the closings, so an address that cannot close can still go to its owner.
 */
const ORDER = [
  "repay",
  "repay",
  "freeze",
  "repay",
  "freeze",
  "handover",
  "repay",
  "close",
  "close",
  "handover",
] as const;
type PermitKind = (typeof ORDER)[number];

export interface Permit {
  kind: PermitKind;
  transaction: Transaction;
}

/** Room between permits, so the owner's own payments do not use up a permit's number. */
const STRIDE = 1_000_000n;
const FIRST_FREEZE = BigInt(ORDER.indexOf("freeze") + 1);
/** XLM that goes with a handover, so an address that holds a little over the agreed 1 XLM can carry its reserve. */
export const HANDOVER_XLM = "0.5";
const PAST_EVERY_PERMIT = BigInt(ORDER.length + 1);

/** The number of a permit, counted from 1. */
export const slotOf = (base: string, index: bigint) => (BigInt(base) + index * STRIDE).toString();

/** The base belongs to one ledger, and the opening has to land before that ledger. */
export const baseForLedger = (ledger: number) => (BigInt(ledger) << 32n).toString();
export const ledgerOfBase = (base: string) => Number(BigInt(base) >> 32n);

export function buildPermits(inputs: PermitInputs, network: Network): Permit[] {
  const { address, sponsor, base, notBefore, terms } = inputs;
  const { usdc } = network;

  // The address takes over its own reserve, and every permit that is left dies with it.
  const takeOver = () => [
    Operation.revokeAccountSponsorship({ account: address, source: sponsor }),
    Operation.revokeTrustlineSponsorship({ account: address, asset: usdc, source: sponsor }),
    Operation.bumpSequence({ bumpTo: slotOf(base, PAST_EVERY_PERMIT) }),
  ];
  const sendXlm = (amount: string) =>
    Operation.payment({ source: sponsor, destination: address, asset: Asset.native(), amount });
  const operations = {
    // The deposit pays the fee and the address takes over its own reserve, or nothing happens at all.
    repay: () => [
      Operation.changeTrust({ asset: usdc }),
      Operation.payment({ destination: sponsor, asset: usdc, amount: terms.fee }),
      sendXlm(terms.xlmReceived),
      ...takeOver(),
    ],
    // For an unused address that holds more XLM than a closing may take. It also lifts the pause.
    handover: () => [Operation.changeTrust({ asset: usdc }), sendXlm(HANDOVER_XLM), ...takeOver()],
    freeze: () => [Operation.changeTrust({ asset: usdc, limit: terms.maxLeftUsdc })],
    close: () => [
      Operation.payment({ destination: sponsor, asset: usdc, amount: terms.maxLeftUsdc }),
      Operation.changeTrust({ asset: usdc, limit: "0" }),
      Operation.accountMerge({ destination: sponsor }),
    ],
  };
  const rules = {
    repay: { after: 0n, idleSeconds: 0, minTime: 0 },
    freeze: { after: 0n, idleSeconds: terms.idleSeconds, minTime: notBefore },
    handover: { after: 0n, idleSeconds: 0, minTime: notBefore },
    close: { after: FIRST_FREEZE, idleSeconds: terms.graceSeconds, minTime: notBefore },
  };

  return ORDER.map((kind, index) => {
    const { after, idleSeconds, minTime } = rules[kind];
    const source = new Account(address, (BigInt(slotOf(base, BigInt(index + 1))) - 1n).toString());
    const builder = new TransactionBuilder(source, {
      fee: "100",
      networkPassphrase: network.passphrase,
      // Permits do not expire: an expired one would leave the reserve locked for good.
      timebounds: { minTime, maxTime: 0 },
    }).setMinAccountSequence(slotOf(base, after));
    if (idleSeconds > 0) builder.setMinAccountSequenceAge(BigInt(idleSeconds));
    for (const operation of operations[kind]()) builder.addOperation(operation);
    return { kind, transaction: builder.build() };
  });
}
