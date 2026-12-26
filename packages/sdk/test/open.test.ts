import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, onTestFinished, test } from "vitest";
import { fileSigner } from "../src/node.ts";
import { createWorld, LIMITS, randomSigner } from "./support/world.ts";

const DAY = 86_400;

test("opens with no XLM, and the first deposit makes it active", async () => {
  const { bowrn, ledger } = await createWorld();
  const signer = randomSigner();
  const account = await bowrn.open({ signer, limits: LIMITS });
  expect(signer.signed).toBe(11);
  expect(await ledger.account(signer.address)).toMatchObject({ xlm: 0n, sponsoredEntries: 3 });
  expect((await account.status()).state).toBe("waiting");

  ledger.deposit(signer.address, "5");
  expect(await account.waitUntilActive()).toMatchObject({
    state: "active",
    usdc: "4.7500000",
    xlm: "1.6000000",
  });
  expect((await ledger.account(signer.address))?.sponsoredEntries).toBe(0);
});

test("says when the signing is done and the service starts", async () => {
  const { bowrn, service } = await createWorld();
  const signer = randomSigner();
  const seen: number[][] = [];
  await bowrn.open({ signer, limits: LIMITS, onSigned: () => seen.push([signer.signed, service.opened]) });
  expect(seen).toEqual([[11, 0]]);
});

test.each(["before", "after"] as const)(
  "an answer lost %s the work still ends in one address",
  async (when) => {
    const { bowrn, service } = await createWorld();
    service.losses.push({ route: "accept", when }, { route: "offers", when }, { route: "status", when });
    const account = await bowrn.open({ signer: randomSigner(), limits: LIMITS });
    expect((await account.status()).state).toBe("waiting");
    expect(service.opened).toBe(1);
  },
);

test.each(["before", "after"] as const)("a ledger answer lost %s it applies is found again", async (loss) => {
  const { bowrn, service, ledger } = await createWorld();
  ledger.losses.push(loss);
  await bowrn.open({ signer: randomSigner(), limits: LIMITS });
  expect(service.opened).toBe(1);
});

test("a program that dies while opening finds its address on the next run", async () => {
  const folder = await mkdtemp(join(tmpdir(), "bowrn-"));
  onTestFinished(() => rm(folder, { recursive: true }));
  const { connect, service } = await createWorld();
  const run = async () => connect().open({ signer: await fileSigner(join(folder, "key")), limits: LIMITS });

  // Every answer to the first run is lost, so all it knows is its key file.
  for (let i = 0; i < 3; i++) service.losses.push({ route: "accept", when: "after" });
  await expect(run()).rejects.toMatchObject({ code: "unavailable", retryable: true });
  const second = await run();
  const third = await run();
  expect(third.address).toBe(second.address);
  expect(service.opened).toBe(1);
});

test("asks again when an offer ran out before it was used", async () => {
  const { bowrn, service, ledger } = await createWorld();
  let slow = 2;
  service.tamper = (offer) => {
    if (slow-- > 0) ledger.skip(60);
    return offer;
  };
  await bowrn.open({ signer: randomSigner(), limits: LIMITS });
  expect(service.calls.filter((route) => route === "offers")).toHaveLength(3);
  expect(service.opened).toBe(1);
});

test("leaves an address alone that someone opened outside bowrn", async () => {
  const { bowrn, ledger } = await createWorld();
  const signer = randomSigner();
  ledger.fund(signer.address);
  await expect(bowrn.open({ signer, limits: LIMITS })).rejects.toMatchObject({ code: "address_exists" });
  await expect(bowrn.connect({ signer })).rejects.toMatchObject({ code: "not_found" });
  expect(signer.signed).toBe(0);
});

test("finds out at once when a signer uses another key", async () => {
  const { bowrn, service } = await createWorld();
  const signer = { ...randomSigner(), address: Keypair.random().publicKey() };
  await expect(bowrn.open({ signer, limits: LIMITS })).rejects.toMatchObject({ code: "bad_signature" });
  expect(service.calls).not.toContain("accept");
});

test("restores a paused address, and its new permits work", async () => {
  const { bowrn, service, ledger } = await createWorld();
  const signer = randomSigner();
  const account = await bowrn.open({ signer, limits: LIMITS });
  ledger.skip(31 * DAY);
  await service.freeze(signer.address);
  expect((await account.status()).state).toBe("frozen");
  expect(() => ledger.deposit(signer.address, "5")).toThrow();
  await expect(account.waitUntilActive()).rejects.toMatchObject({ code: "not_active" });

  await bowrn.restore({ signer, limits: LIMITS });
  ledger.deposit(signer.address, "5");
  expect((await account.waitUntilActive()).usdc).toBe("4.7500000");
});

test("never signs a restore for an address that is already active", async () => {
  const { bowrn, ledger } = await createWorld();
  const signer = randomSigner();
  const account = await bowrn.open({ signer, limits: LIMITS });
  ledger.deposit(signer.address, "5");
  await account.waitUntilActive();
  signer.signed = 0;
  await expect(bowrn.restore({ signer, limits: LIMITS })).rejects.toMatchObject({ code: "bad_offer" });
  expect(signer.signed).toBe(0);
});
