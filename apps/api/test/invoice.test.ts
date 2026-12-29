import type { Invoice } from "@bowrn/sdk";
import { type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import type { SendKind } from "../src/store.ts";
import { createOpened, createWorld, LIMITS, PATIENT, until, type World } from "./support/world.ts";

/** An active address with 4.75 USDC, ready to ask for money. */
async function createPayee(settings: Record<string, string> = PATIENT) {
  const world = await createOpened(settings);
  world.ledger.deposit(world.address, "5");
  await world.stateIs("active");
  const { account, bowrn, ledger, sponsor } = world;
  const becomes = async (address: string, state: Invoice["state"]) =>
    until(async () => (await bowrn.invoice(address)).state === state);
  const usdcOf = async (address: string) => (await ledger.account(address))?.usdc?.balance;
  const isGone = (address: string) =>
    until(async () => !(await ledger.account(address)) && ledger.coveredBy(sponsor.publicKey()).length === 0);
  return { ...world, account, becomes, usdcOf, isGone };
}
const HAD = 47_500_000n;

describe("an invoice", () => {
  test("passes the whole amount on, refuses another payment and gives its reserve back", async () => {
    const { account, address, bowrn, ledger, becomes, usdcOf, isGone, lines } = await createPayee();
    const invoice = await account.createInvoice({ amount: "25" });
    expect(invoice).toMatchObject({ payee: address, amount: "25.0000000", state: "open", number: 0 });
    expect(await ledger.account(invoice.address)).toMatchObject({ xlm: 0n, sponsoredEntries: 3 });
    expect(() => ledger.deposit(invoice.address, "25.0000001")).toThrow("refused");
    ledger.deposit(invoice.address, "24");
    await until(async () => (await bowrn.invoice(invoice.address)).received === "24.0000000");
    expect((await bowrn.invoice(invoice.address)).state).toBe("open");
    ledger.deposit(invoice.address, "1");
    await becomes(invoice.address, "paid");
    expect(await usdcOf(address)).toBe(HAD + 250_000_000n);
    await isGone(invoice.address);
    expect(await account.invoices()).toMatchObject([{ state: "paid", received: "25.0000000" }]);
    expect((await account.invoices())[0]?.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(lines.filter((line) => line.includes('"alarm"'))).toEqual([]);
  });

  test("closes by itself when nobody pays, and the next one has another address", async () => {
    const { account, becomes, isGone } = await createPayee();
    const first = await account.createInvoice({ amount: "25", payWithinSeconds: 1 });
    await becomes(first.address, "closed");
    await isGone(first.address);
    const second = await account.createInvoice({ amount: "8.5" });
    expect(second.number).toBe(1);
    expect(second.address).not.toBe(first.address);
    expect((await account.invoices()).map(({ number }) => number)).toEqual([1, 0]);
  });

  test("a part stays past the date, until the rest comes", async () => {
    const { account, address, ledger, becomes, usdcOf } = await createPayee();
    const { address: invoice } = await account.createInvoice({ amount: "25", payWithinSeconds: 1 });
    ledger.deposit(invoice, "24");
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    expect(await usdcOf(invoice)).toBe(240_000_000n);
    ledger.deposit(invoice, "1");
    await becomes(invoice, "paid");
    expect(await usdcOf(address)).toBe(HAD + 250_000_000n);
  });

  test("its payee takes a part and closes it, also while the service is down", async () => {
    const world = await createPayee();
    const { account, address, ledger, usdcOf, service } = world;
    const invoice = await account.createInvoice({ amount: "25" });
    ledger.deposit(invoice.address, "24");
    await until(async () => (await account.invoices())[0]?.received === "24.0000000");
    await service.stop();
    expect((await account.closeInvoice(invoice.address)).status).toBe("confirmed");
    expect(await usdcOf(address)).toBe(HAD + 240_000_000n);
    const again = world.client((await world.start()).url);
    await until(async () => (await again.invoice(invoice.address)).state === "taken");
    await world.isGone(invoice.address);
  }, 30_000);

  test("its payee cancels it before anything arrives", async () => {
    const { account, becomes, isGone, address, usdcOf } = await createPayee();
    const invoice = await account.createInvoice({ amount: "25" });
    await account.closeInvoice(invoice.address);
    await becomes(invoice.address, "closed");
    await isGone(invoice.address);
    expect(await usdcOf(address)).toBe(HAD);
    await expect(account.closeInvoice(invoice.address)).rejects.toMatchObject({ code: "invoice_over" });
  });

  test("the whole amount that lands just before the expiry still goes to the payee", async () => {
    const { account, address, ledger, horizon, becomes, usdcOf, isGone } = await createPayee();
    const { address: invoice } = await account.createInvoice({ amount: "25", payWithinSeconds: 1 });
    let once = true;
    horizon.fate = (kind) => {
      if (kind === "expire" && once) ledger.deposit(invoice, "25");
      if (kind === "expire") once = false;
      return "normal";
    };
    await becomes(invoice, "paid");
    expect(once).toBe(false);
    expect(await usdcOf(address)).toBe(HAD + 250_000_000n);
    await isGone(invoice);
  });

  test("waits with the money while its payee cannot take it", async () => {
    const { account, address, ledger, becomes, usdcOf, look } = await createPayee();
    const { address: invoice } = await account.createInvoice({ amount: "25" });
    ledger.setLimit(address, "10");
    ledger.deposit(invoice, "25");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await usdcOf(invoice)).toBe(250_000_000n);
    expect(look((store) => store.permits(2))).toHaveLength(8);
    ledger.setLimit(address, "1000");
    await becomes(invoice, "paid");
    expect(await usdcOf(address)).toBe(HAD + 250_000_000n);
  });

  test("XLM sent to it by mistake goes on to the payee", async () => {
    const { account, address, ledger, becomes, look } = await createPayee();
    const { address: invoice } = await account.createInvoice({ amount: "25" });
    ledger.giveXlm(invoice, "3");
    ledger.deposit(invoice, "25");
    await becomes(invoice, "paid");
    await until(async () => (await ledger.account(address))?.xlm === 46_000_000n);
    await until(() => look((store) => store.owedRefunds().length === 0));
    expect(ledger.setAside).toEqual([]);
  });

  test("test money pays what is missing and no more", async () => {
    const { account, bowrn, becomes } = await createPayee();
    const { address } = await account.createInvoice({ amount: "7" });
    await bowrn.sendTestUsdc(address);
    await until(async () => (await bowrn.invoice(address)).received === "5.0000000");
    await bowrn.sendTestUsdc(address);
    await becomes(address, "paid");
    await expect(bowrn.sendTestUsdc(address)).rejects.toMatchObject({ code: "invoice_over" });
  });

  test("no permit of a paid invoice does anything any more", async () => {
    const world = await createPayee();
    const { account, address, ledger, sponsor, usdcOf } = world;
    const { passphrase } = world.config().network;
    const invoice = await account.createInvoice({ amount: "25" });
    const copy = world.look((store) => store.permits(2));
    ledger.deposit(invoice.address, "25");
    await world.becomes(invoice.address, "paid");
    await world.isGone(invoice.address);
    for (const { xdr } of copy) {
      const permit = TransactionBuilder.fromXDR(xdr, passphrase) as Transaction;
      const outer = TransactionBuilder.buildFeeBumpTransaction(sponsor, "1000", permit, passphrase);
      outer.sign(sponsor);
      await ledger.submit(outer);
    }
    expect(await usdcOf(address)).toBe(HAD + 250_000_000n);
  });
});

describe("who can open an invoice", () => {
  test("an address without a deposit cannot, and neither can an invoice", async () => {
    const { account, ledger, address, stateIs } = await createOpened(PATIENT);
    await expect(account.createInvoice({ amount: "25" })).rejects.toMatchObject({ code: "not_active" });
    ledger.deposit(address, "5");
    await stateIs("active");
    await expect(account.createInvoice({ amount: "0.001" })).rejects.toMatchObject({ code: "bad_amount" });
  });

  test("one address has ten open at most, and gets the place back", async () => {
    const { account, isGone } = await createPayee();
    const opened: Invoice[] = [];
    for (let count = 0; count < 10; count++) opened.push(await account.createInvoice({ amount: "1" }));
    await expect(account.createInvoice({ amount: "1" })).rejects.toMatchObject({ code: "too_many_invoices" });
    for (const { address } of opened) await account.closeInvoice(address);
    await isGone(opened[9]?.address ?? "");
    await until(async () => (await account.invoices()).every(({ state }) => state === "closed"));
    expect((await account.createInvoice({ amount: "1" })).number).toBe(10);
  }, 60_000);

  test("two windows at once get two invoices", async () => {
    const { account, bowrn, signer } = await createPayee();
    const other = bowrn.account({ signer });
    const both = await Promise.all([
      account.createInvoice({ amount: "1" }),
      other.createInvoice({ amount: "2" }),
    ]);
    expect(new Set(both.map(({ address }) => address)).size).toBe(2);
    for (const { address } of both) expect((await account.closeInvoice(address)).status).toBe("confirmed");
  }, 30_000);

  test("nobody can put one on someone else's list", async () => {
    const { address, account, service } = await createPayee();
    const stranger = randomSigner();
    // The address of the payee with the key of a stranger.
    const thief = (await createThief(service.url, stranger, address)) as typeof account;
    await expect(thief.createInvoice({ amount: "25" })).rejects.toMatchObject({ code: "bad_signature" });
    expect(await account.invoices()).toEqual([]);
  });

  test("an invoice is no wallet, and a wallet is no invoice", async () => {
    const { account, address, bowrn, service } = await createPayee();
    const invoice = await account.createInvoice({ amount: "25" });
    expect((await fetch(`${service.url}/v1/addresses/${invoice.address}`)).status).toBe(404);
    await expect(bowrn.invoice(address)).rejects.toMatchObject({ code: "not_found" });
    await expect(
      bowrn.account({ signer: randomSigner() }).closeInvoice(invoice.address),
    ).rejects.toMatchObject({ code: "not_allowed" });
  });
});

/** A client that signs correctly for keys it derives, but approves with a key that is not the payee's. */
async function createThief(url: string, stranger: ReturnType<typeof randomSigner>, payee: string) {
  const { Account } = await import("../../../packages/sdk/src/account.ts");
  const { Service } = await import("../../../packages/sdk/src/service.ts");
  const { TESTNET } = await import("@bowrn/sdk");
  const signer = { address: payee, sign: stranger.sign };
  const never = () => Promise.reject(new Error("It never gets that far."));
  const ledger = { latest: never, account: never, transaction: never, submit: never, feePerOperation: never };
  return new Account({ signer, network: TESTNET, ledger, service: new Service({ url }), sponsor: payee });
}

const KINDS = ["open", "settle", "expire", "bury"] as const satisfies SendKind[];
const MOMENTS = ["arrived", "applied", "answered"] as const;
const cases = KINDS.flatMap((kind) => MOMENTS.map((moment) => ({ kind, moment })));

// Real processes and a real SIGKILL, so only what reached the disk is left.
test.concurrent.for(cases)(
  "killed when the $kind of an invoice has $moment",
  { timeout: 90_000 },
  async ({ kind, moment }, { onTestFinished }) => {
    const world: World = await createWorld(PATIENT, { onTestFinished });
    const { ledger, horizon, sponsor } = world;
    const signer = randomSigner();
    let service = await world.spawn();
    let dead: Promise<void> | undefined;
    let kills = 0;
    let isArmed = false;
    const insist = <T>(job: () => Promise<T>) =>
      until(async () => {
        if (dead) {
          await dead;
          dead = undefined;
          service = await world.spawn();
        }
        return job().then(
          () => true,
          () => false,
        );
      }, 40_000);
    const account = () => world.client(service.url).account({ signer });
    await insist(() => world.client(service.url).open({ signer, limits: LIMITS }));
    ledger.deposit(signer.address, "5");
    await insist(async () => expect((await account().status()).state).toBe("active"));

    isArmed = true;
    horizon.fate = (sent) =>
      isArmed && sent === kind && moment === "arrived" && !kills ? "before" : "normal";
    horizon.onSubmit = (sent, now) => {
      if (!isArmed || sent !== kind || now !== moment || kills > 0) return;
      kills++;
      dead = service.kill();
    };
    const payWithinSeconds = kind === "expire" ? 1 : 600;
    await insist(async () => {
      if ((await account().invoices()).length === 0)
        await account().createInvoice({ amount: "25", payWithinSeconds });
      expect(await account().invoices()).not.toHaveLength(0);
    });
    // A program that asks again while the lost one is still opening ends with two. Each has to come out right.
    const invoices = await account().invoices();
    if (kind !== "expire") for (const { address } of invoices) ledger.deposit(address, "25");
    const end = kind === "expire" ? "closed" : "paid";
    await insist(async () =>
      expect((await account().invoices()).map(({ state }) => state)).toEqual(invoices.map(() => end)),
    );
    await insist(async () => expect(ledger.coveredBy(sponsor.publicKey())).toEqual([]));
    await insist(async () => expect(world.look((store) => store.pendingSends())).toEqual([]));

    expect(kills).toBe(1);
    expect((await ledger.account(signer.address))?.usdc?.balance).toBe(
      HAD + (end === "paid" ? 250_000_000n * BigInt(invoices.length) : 0n),
    );
  },
);
