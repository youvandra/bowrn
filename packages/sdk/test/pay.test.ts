import { Keypair, MuxedAccount, Account as Source, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { Account } from "../src/account.ts";
import { Bowrn, type BowrnErrorCode, type PaymentRequest, TESTNET } from "../src/index.ts";
import { Service } from "../src/service.ts";
import { FakeLedger, type Funding } from "./support/ledger.ts";
import { randomSigner } from "./support/world.ts";

// Payments never touch the service, so it points nowhere. Time is faked, because a lost payment takes a minute.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const shop = Keypair.random().publicKey();
const muxedShop = new MuxedAccount(new Source(shop, "0"), "42").accountId();

function setup({ payer = {}, receiver = {} }: { payer?: Funding; receiver?: Funding | null } = {}) {
  const ledger = new FakeLedger();
  const signer = randomSigner();
  ledger.fund(signer.address, { xlm: "1.6", usdc: "10", ...payer });
  if (receiver) ledger.fund(shop, { usdc: "0", ...receiver });
  const service = new Service({ url: "http://127.0.0.1:9" });
  const account = new Account({ signer, network: TESTNET, ledger, service, sponsor: shop });
  const received = async () => (await ledger.account(shop))?.usdc?.balance;
  return { ledger, signer, account, received };
}

/** Lets a payment run through as much waiting as it needs. */
async function finish<T>(job: Promise<T>): Promise<T> {
  let done = false;
  const settled = job.finally(() => {
    done = true;
  });
  settled.catch(() => undefined);
  while (!done) await vi.advanceTimersByTimeAsync(1_000);
  return settled;
}

test("a payment can be checked without signing it", async () => {
  const { account, signer, received } = setup();
  await account.checkPayment({ to: shop, amount: "8" });
  await expect(account.checkPayment({ to: shop, amount: "11" })).rejects.toMatchObject({
    code: "insufficient_usdc",
  });
  expect(signer.signed).toBe(0);
  expect(await received()).toBe(0n);
});

test("a check that Stellar does not answer says so", async () => {
  const { account, ledger } = setup();
  vi.spyOn(ledger, "feePerOperation").mockRejectedValue(new Error("503"));
  await expect(account.checkPayment({ to: shop, amount: "8" })).rejects.toMatchObject({
    code: "stellar_unavailable",
    retryable: true,
  });
});

test("an address that is known pays without asking the service", async () => {
  const { ledger, signer, received } = setup();
  const bowrn = new Bowrn({ url: "http://127.0.0.1:9", sponsor: shop, ledger });
  await finish(bowrn.account({ signer }).pay({ to: shop, amount: "8" }));
  expect(await received()).toBe(80_000_000n);
});

describe("one payment, whatever happens to the answers", () => {
  test("pays without the service", async () => {
    const { account, received } = setup();
    expect(await finish(account.pay({ to: shop, amount: "8.00" }))).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test("pays where Node's Buffer does not exist, as in a browser", async () => {
    const { account, received } = setup();
    vi.stubGlobal("Buffer", undefined);
    onTestFinished(() => void vi.unstubAllGlobals());
    const { xdr } = await account.preparePayment({ to: shop, amount: "8" });
    expect(await finish(account.resumePayment(xdr))).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test.each([[["before"]], [["after"]], [["before", "before", "after"]]] as const)(
    "answers lost: %j",
    async (losses) => {
      const { ledger, account, received } = setup();
      ledger.losses.push(...losses);
      expect(await finish(account.pay({ to: shop, amount: "8" }))).toMatchObject({ status: "confirmed" });
      expect(await received()).toBe(80_000_000n);
    },
  );

  test("the network is down for a while", async () => {
    const { ledger, account, received } = setup();
    vi.spyOn(ledger, "latest")
      .mockRejectedValueOnce(new Error("503"))
      .mockRejectedValueOnce(new Error("503"));
    expect(await finish(account.pay({ to: shop, amount: "8" }))).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test("fails only once the ledger has passed the expiry", async () => {
    const { ledger, account, received } = setup();
    ledger.losses.push(...Array<"before">(100).fill("before"));
    const started = Date.now();
    expect(await finish(account.pay({ to: shop, amount: "8" }))).toMatchObject({ status: "failed" });
    expect(Date.now() - started).toBeGreaterThan(60_000);
    expect(await received()).toBe(0n);
  });

  test("is not called failed by a server that is a little behind", async () => {
    const { ledger, account, received } = setup();
    const prepared = await account.preparePayment({ to: shop, amount: "8" });
    // It lands at once, the answer is lost, and nothing sent later gets through.
    ledger.losses.push("after", ...Array<"before">(100).fill("before"));
    const seenAt = Date.now() + 68_000;
    const lookUp = ledger.transaction.bind(ledger);
    vi.spyOn(ledger, "transaction").mockImplementation(async (hash) =>
      Date.now() < seenAt ? undefined : lookUp(hash),
    );
    expect(await finish(prepared.submit())).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test("stays pending while nobody knows, and the saved payment is resumed", async () => {
    const { ledger, account, received } = setup();
    const prepared = await account.preparePayment({ to: shop, amount: "8" });
    ledger.losses.push("after");
    // It is sent after the first lookup, and every later lookup goes unanswered.
    const lookup = vi.spyOn(ledger, "transaction").mockResolvedValueOnce(undefined);
    lookup.mockRejectedValue(new Error("503"));
    expect(await finish(prepared.submit())).toMatchObject({ status: "pending", hash: prepared.hash });
    lookup.mockRestore();
    expect(await finish(account.resumePayment(prepared.xdr))).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test("resuming a payment that was never sent sends it, and a second time changes nothing", async () => {
    const { account, received } = setup();
    const { xdr } = await account.preparePayment({ to: shop, amount: "8" });
    await finish(account.resumePayment(xdr));
    expect(await finish(account.resumePayment(xdr))).toMatchObject({ status: "confirmed" });
    expect(await received()).toBe(80_000_000n);
  });

  test("payments made at the same time go one after another", async () => {
    const { account, received } = setup();
    const amounts = ["1", "2", "3"];
    const payments = await finish(Promise.all(amounts.map((amount) => account.pay({ to: shop, amount }))));
    expect(payments.map(({ status }) => status)).toEqual(["confirmed", "confirmed", "confirmed"]);
    expect(await received()).toBe(60_000_000n);
  });
});

describe("refused before anything is signed", () => {
  const cases: [string, BowrnErrorCode, Partial<PaymentRequest>, Parameters<typeof setup>[0]?][] = [
    ["zero", "bad_amount", { amount: "0" }],
    ["a negative amount", "bad_amount", { amount: "-1" }],
    ["eight decimals", "bad_amount", { amount: "0.00000001" }],
    [
      "a mistyped address",
      "bad_destination",
      { to: `${shop.slice(0, -1)}${shop.endsWith("A") ? "B" : "A"}` },
    ],
    ["a secret key", "bad_destination", { to: Keypair.random().secret() }],
    ["an address that is not open", "destination_missing", {}, { receiver: null }],
    ["an address without USDC", "destination_no_usdc", {}, { receiver: { xlm: "5" } as Funding }],
    ["an address that is full", "destination_no_usdc", {}, { receiver: { limit: "7" } }],
    [
      "an address USDC was not authorized for",
      "destination_no_usdc",
      {},
      { receiver: { authorized: false } },
    ],
    ["a missing memo", "memo_required", {}, { receiver: { memoRequired: true } }],
    ["an empty memo", "bad_memo", { memo: { type: "text", value: "" } }],
    ["a memo over 28 bytes", "bad_memo", { memo: { type: "text", value: "é".repeat(15) } }],
    ["a memo id with letters", "bad_memo", { memo: { type: "id", value: "12a" } }],
    ["a negative memo id", "bad_memo", { memo: { type: "id", value: "-1" } }],
    ["a memo id over 64 bits", "bad_memo", { memo: { type: "id", value: (1n << 64n).toString() } }],
    ["a short memo hash", "bad_memo", { memo: { type: "hash", value: "ab" } }],
    ["a second memo on an M address", "bad_memo", { to: muxedShop, memo: { type: "id", value: "1" } }],
    ["more than the address holds", "insufficient_usdc", { amount: "10.0000001" }],
    ["no XLM for the network fee", "insufficient_xlm", {}, { payer: { xlm: "1.5" } }],
  ];

  test.each(cases)("%s", async (_name, code, request, world) => {
    const { account, signer, ledger } = setup(
      code === "destination_no_usdc" && world?.receiver?.xlm ? { receiver: null } : world,
    );
    if (world?.receiver?.xlm) ledger.fund(shop, { xlm: "5" });
    await expect(finish(account.pay({ to: shop, amount: "8", ...request }))).rejects.toMatchObject({ code });
    expect(signer.signed).toBe(0);
    expect(ledger.submissions).toBe(0);
  });

  test("its own address", async () => {
    const { account } = setup();
    const pay = account.pay({ to: account.address, amount: "1" });
    await expect(finish(pay)).rejects.toMatchObject({ code: "bad_destination" });
  });
});

describe("destinations that name their customer", () => {
  test.each<[string, Partial<PaymentRequest>]>([
    ["a text memo", { memo: { type: "text", value: "order 7" } }],
    ["an id memo", { memo: { type: "id", value: "18446744073709551615" } }],
    ["a hash memo", { memo: { type: "hash", value: "AB".repeat(32) } }],
    ["an M address", { to: muxedShop }],
  ])("%s satisfies a required memo", async (_name, request) => {
    const { account, received } = setup({ receiver: { memoRequired: true } });
    await finish(account.pay({ to: shop, amount: "8", ...request }));
    expect(await received()).toBe(80_000_000n);
  });
});

describe("a saved payment is checked before it is sent", () => {
  test("text that is not a payment", async () => {
    const { account } = setup();
    await expect(account.resumePayment("AAAA")).rejects.toMatchObject({ code: "bad_payment" });
  });

  test("a payment from another address", async () => {
    const { xdr } = await setup().account.preparePayment({ to: shop, amount: "8" });
    await expect(setup().account.resumePayment(xdr)).rejects.toMatchObject({ code: "bad_payment" });
  });

  test("a payment that was changed after signing", async () => {
    const { account, ledger } = setup();
    const { xdr } = await account.preparePayment({ to: shop, amount: "8" });
    const envelope = TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
    const { xdr: other } = await account.preparePayment({ to: shop, amount: "9" });
    const changed = TransactionBuilder.fromXDR(other, TESTNET.passphrase);
    changed.signatures.length = 0;
    changed.signatures.push(...envelope.signatures);
    await expect(account.resumePayment(changed.toXDR())).rejects.toMatchObject({ code: "bad_payment" });
    expect(ledger.submissions).toBe(0);
  });
});
