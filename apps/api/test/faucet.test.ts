import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { createWorld, PATIENT } from "./support/world.ts";

const MANY = { ...PATIENT, BOWRN_TEST_PAYMENTS_PER_DAY: "100" };

test.concurrent("people who ask at the same moment share a payment", async ({ onTestFinished }) => {
  const world = await createWorld(MANY, { onTestFinished });
  const { url } = await world.start();
  const people = Array.from({ length: 12 }, () => Keypair.random().publicKey());
  for (const address of people) world.ledger.fund(address, { usdc: "0" });
  const closed = Keypair.random().publicKey();
  const before = world.ledger.submissions;

  const bowrn = world.client(url);
  const [refused, ...payments] = await Promise.allSettled(
    [closed, ...people].map((address) => bowrn.sendTestUsdc(address)),
  );
  // One that cannot be paid does not spoil it for the others.
  expect(refused).toMatchObject({ status: "rejected", reason: { code: "destination_missing" } });
  expect(payments.every(({ status }) => status === "fulfilled")).toBe(true);
  for (const address of people)
    expect((await world.ledger.account(address))?.usdc?.balance).toBe(50_000_000n);
  expect(world.ledger.submissions - before).toBeLessThan(5);
});

test.concurrent("an empty faucet blames nobody, and tells the operator", async ({ onTestFinished }) => {
  const world = await createWorld(MANY, { onTestFinished });
  const faucet = world.config().faucet?.publicKey() ?? "";
  world.ledger.fund(faucet, { xlm: "100", usdc: "7" });
  const { url } = await world.start();
  const address = Keypair.random().publicKey();
  world.ledger.fund(address, { usdc: "0" });
  const alarms = () => world.look((store) => store.alarms().map(({ key }) => key));

  const bowrn = world.client(url);
  await bowrn.sendTestUsdc(address);
  expect(alarms()).toContain("faucet");
  await expect(bowrn.sendTestUsdc(address)).rejects.toMatchObject({ code: "unavailable" });
  world.ledger.deposit(faucet, "500");
  await bowrn.sendTestUsdc(address);
  expect(alarms()).not.toContain("faucet");
});
