import { Keypair, Account as Source, type Transaction } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { TESTNET } from "../src/index.ts";
import { checkInvoiceOffer, INVOICE_VERSION, type InvoiceOffer, invoiceSigner } from "../src/invoice.ts";
import { buildOpening } from "../src/opening.ts";
import { baseForLedger } from "../src/permits.ts";
import { FakeLedger } from "./support/ledger.ts";
import { randomSigner } from "./support/world.ts";

const [sponsor, payee, address, thief] = [0, 1, 2, 3].map(() => Keypair.random().publicKey()) as [
  string,
  string,
  string,
  string,
];
const WEEK = 604_800;

async function setup(change: Partial<InvoiceOffer> & { limit?: string; to?: string; from?: string } = {}) {
  const ledger = new FakeLedger();
  const { limit = "25.0000000", to = address, from = sponsor, ...rest } = change;
  const base = rest.base ?? baseForLedger((await ledger.latest()).sequence + 6);
  const inputs = { address: to, base, limit, source: new Source(from, "1"), feePerOperation: "1000" };
  const offer: InvoiceOffer = {
    id: "offer",
    version: INVOICE_VERSION,
    sponsor,
    base,
    dueAt: Math.floor(Date.now() / 1000) + WEEK,
    opening: buildOpening("open", inputs, TESTNET).toXDR(),
    ...rest,
  };
  const asked = { address, sponsor, payee, amount: "25.0000000", payWithinSeconds: WEEK };
  return { ledger, check: () => checkInvoiceOffer(offer, { ...asked, network: TESTNET, ledger }) };
}

test("everything it signs pays the payee, or closes the address while it is empty", async () => {
  const { check } = await setup();
  const [opening, ...permits] = (await check()) as [Transaction, ...Transaction[]];
  expect(opening.operations).toHaveLength(5);
  const told = permits.map(({ operations }) =>
    operations.map((operation) => {
      if (operation.type === "payment") return `${operation.amount} to ${operation.destination === payee}`;
      if (operation.type === "changeTrust") return `limit ${operation.limit}`;
      return operation.type;
    }),
  );
  const settle = ["25.0000000 to true", "limit 0.0000000"];
  const expire = ["limit 0.0000000", "accountMerge"];
  const bury = ["accountMerge"];
  expect(told).toEqual([settle, settle, expire, settle, expire, settle, bury, bury]);
});

test.each([
  ["another sponsor", { sponsor: thief }, "bad_offer"],
  ["another limit", { limit: "24" }, "bad_offer"],
  ["another address", { to: thief }, "bad_offer"],
  ["another payer", { from: thief }, "bad_offer"],
  ["another date", { dueAt: Math.floor(Date.now() / 1000) + 60 }, "bad_offer"],
  ["a number far ahead", { base: baseForLedger(9_000_000) }, "bad_offer"],
  ["a number that is over", { base: baseForLedger(1_000) }, "stale_offer"],
  ["another version", { version: 99 }, "sdk_outdated"],
  ["no transaction", { opening: "AAAA" }, "bad_offer"],
])("a service that proposes %s gets no signature", async (_name, change, code) => {
  const { check } = await setup(change);
  await expect(check()).rejects.toMatchObject({ code });
});

test("an address that is open already is refused", async () => {
  const { ledger, check } = await setup();
  ledger.fund(address, { usdc: "0" });
  await expect(check()).rejects.toMatchObject({ code: "address_exists" });
});

test("the key of an invoice comes out of the payee's key, each time the same", async () => {
  const pair = Keypair.random();
  const keyOf = async (number: number, network = TESTNET) =>
    (await invoiceSigner(randomSigner(pair), number, network)).address;
  expect(await keyOf(0)).toBe(await keyOf(0));
  const others = [keyOf(0), keyOf(1), keyOf(0, { ...TESTNET, passphrase: "another network" })];
  expect(new Set(await Promise.all(others)).size).toBe(3);
});

test("a signer that signs differently each time is refused", async () => {
  const pair = Keypair.random();
  let turn = 0;
  const sign = async (hash: Uint8Array) => (turn++ ? new Uint8Array(64) : pair.sign(hash));
  const wanted = invoiceSigner({ address: pair.publicKey(), sign }, 0, TESTNET);
  await expect(wanted).rejects.toMatchObject({ code: "bad_signature" });
});
