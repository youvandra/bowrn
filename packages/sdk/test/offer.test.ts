import { Account, Asset, Keypair, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, test } from "vitest";
import { type BowrnErrorCode, TESTNET } from "../src/index.ts";
import type { Offer } from "../src/offer.ts";
import { ledgerOfBase } from "../src/permits.ts";
import { createWorld, LIMITS, randomSigner, TERMS } from "./support/world.ts";

const LEDGER = 1n << 32n;
type XdrOperation = ReturnType<typeof Operation.payment>;
type Build = (builder: TransactionBuilder, operations: XdrOperation[]) => void;

function operationsOf(transaction: Transaction): XdrOperation[] {
  const { tx } = transaction;
  return [...tx.operations] as XdrOperation[];
}

/** The honest opening, rebuilt with one thing changed. */
function reopen(offer: Offer, change: Build, { bounds = true, source = "", fee = "1000" } = {}): Offer {
  const honest = new Transaction(offer.opening, TESTNET.passphrase);
  const account = new Account(source || honest.source, (BigInt(honest.sequence) - 1n).toString());
  const builder = new TransactionBuilder(account, {
    fee,
    networkPassphrase: TESTNET.passphrase,
    timebounds: { minTime: 0, maxTime: 0 },
  });
  if (bounds) builder.setLedgerbounds(0, ledgerOfBase(offer.base));
  change(builder, operationsOf(honest));
  return { ...offer, opening: builder.build().toXDR() };
}
const keep: Build = (builder, operations) => {
  for (const operation of operations) builder.addOperation(operation);
};
const stranger = Keypair.random().publicKey();

const hostile: [string, BowrnErrorCode, (offer: Offer) => Offer][] = [
  [
    "a base near 2^63",
    "bad_offer",
    (offer) => ({ ...offer, base: (((1n << 31n) - 1n) * LEDGER).toString() }),
  ],
  [
    "a base too far ahead",
    "bad_offer",
    (offer) => ({ ...offer, base: `${BigInt(offer.base) + 100n * LEDGER}` }),
  ],
  ["a base with low bits set", "bad_offer", (offer) => ({ ...offer, base: `${BigInt(offer.base) + 1n}` })],
  ["another sponsor", "bad_offer", (offer) => ({ ...offer, sponsor: stranger })],
  ["a closing date in the past", "bad_offer", (offer) => ({ ...offer, notBefore: 1 })],
  ["a closing date years away", "bad_offer", (offer) => ({ ...offer, notBefore: 4_000_000_000 })],
  ["another kind", "bad_offer", (offer) => ({ ...offer, kind: "restore" })],
  ["another permit version", "sdk_outdated", (offer) => ({ ...offer, permitVersion: 2 })],
  ["an opening that is not a transaction", "bad_offer", (offer) => ({ ...offer, opening: "AAAA" })],
  [
    "an opening with a payment added",
    "bad_offer",
    (offer) =>
      reopen(offer, (builder, operations) => {
        keep(builder, operations);
        builder.addOperation(
          Operation.payment({
            destination: stranger,
            asset: Asset.native(),
            amount: "1",
            source: offer.sponsor,
          }),
        );
      }),
  ],
  [
    "an opening with an operation missing",
    "bad_offer",
    (offer) => reopen(offer, (builder, operations) => keep(builder, operations.slice(0, -1))),
  ],
  ["an opening that never expires", "bad_offer", (offer) => reopen(offer, keep, { bounds: false })],
  ["an opening with a huge network fee", "bad_offer", (offer) => reopen(offer, keep, { fee: "100001" })],
  ["an opening sent by someone else", "bad_offer", (offer) => reopen(offer, keep, { source: stranger })],
];

describe("a hostile service gets no signature", () => {
  test("the rebuilt opening is honest when nothing changes", async () => {
    const { bowrn, service } = await createWorld();
    service.tamper = (offer) => reopen(offer, keep);
    await expect(bowrn.open({ signer: randomSigner(), limits: LIMITS })).resolves.toBeDefined();
  });

  test.each(hostile)("%s", async (_name, code, tamper) => {
    const { bowrn, service, ledger } = await createWorld();
    const signer = randomSigner();
    service.tamper = tamper;
    await expect(bowrn.open({ signer, limits: LIMITS })).rejects.toMatchObject({ code });
    expect(signer.signed).toBe(0);
    expect(ledger.submissions).toBe(0);
  });
});

describe("terms worse than agreed get no signature", () => {
  test.each([
    ["a higher fee", { fee: "0.2500001" }],
    ["more USDC left behind", { maxLeftUsdc: "0.3" }],
    ["more XLM left behind", { maxLeftXlm: "1.1" }],
    ["less XLM received", { xlmReceived: "1.5999999" }],
    ["a shorter idle time", { idleSeconds: LIMITS.minIdleSeconds - 1 }],
  ])("%s", async (_name, change) => {
    const { bowrn, service } = await createWorld();
    const signer = randomSigner();
    service.tamper = (offer) => ({ ...offer, terms: { ...offer.terms, ...change } });
    await expect(bowrn.open({ signer, limits: LIMITS })).rejects.toMatchObject({ code: "terms_over_limit" });
    await expect(bowrn.open({ signer, terms: TERMS })).rejects.toMatchObject({ code: "terms_changed" });
    expect(signer.signed).toBe(0);
  });

  test("a person who accepted the exact terms can open", async () => {
    const { bowrn } = await createWorld();
    await expect(bowrn.open({ signer: randomSigner(), terms: await bowrn.terms() })).resolves.toBeDefined();
  });
});
