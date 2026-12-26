import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import type { SendKind } from "../src/store.ts";
import { createWorld, LIMITS, PATIENT, until } from "./support/world.ts";

test.concurrent("a 504 for an opening that lands, on a server that is behind", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { ledger, horizon } = world;
  const signer = randomSigner();
  const { url } = await world.start();
  let once = true;
  horizon.fate = (kind) => {
    if (kind !== "open" || !once) return "normal";
    once = false;
    horizon.hidden.add(signer.address);
    const saved = world.look((store) => store.pendingSends());
    for (const { hash } of saved) horizon.hidden.add(hash);
    setTimeout(() => horizon.hidden.clear(), 3_000);
    return "after";
  };
  const bowrn = world.client(url);
  await until(async () =>
    bowrn.open({ signer, limits: LIMITS }).then(
      () => true,
      () => false,
    ),
  );
  expect(world.look((store) => store.loanOf(signer.address))).toMatchObject({ id: 1, state: "waiting" });
  expect(world.look((store) => store.permits(1))).toHaveLength(10);
  ledger.deposit(signer.address, "5");
  await until(async () => (await ledger.account(signer.address))?.sponsoredEntries === 0);
});

test.concurrent("an opening that never lands is given up, and asked for again", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  let lost = 0;
  // Lost for longer than the 1.2 seconds an offer lives here.
  const until = Date.now() + 2_000;
  world.horizon.fate = (kind) => {
    if (kind !== "open" || Date.now() > until) return "normal";
    lost++;
    return "before";
  };
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  expect(lost).toBeGreaterThan(0);
  expect(world.look((store) => store.places(0))).toEqual({ open: 1, recent: 1 });
});

test.concurrent("every first answer is lost, through a whole unused life", async ({ onTestFinished }) => {
  const world = await createWorld({}, { onTestFinished });
  const { horizon, ledger, sponsor } = world;
  const before = (await ledger.account(sponsor.publicKey()))?.usdc?.balance;
  const { url } = await world.start();
  const seen = new Set<SendKind>();
  horizon.fate = (kind) => {
    if (seen.has(kind)) return "normal";
    seen.add(kind);
    return "after";
  };
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  await until(async () => (await ledger.account(signer.address)) === undefined);
  await until(() => world.look((store) => store.pendingSends().length === 0));
  expect([...seen]).toEqual(["open", "freeze", "topup", "close"]);
  expect((await ledger.account(sponsor.publicKey()))?.usdc?.balance).toBe(before);
});

test.concurrent("a repayment that fails on the ledger waits, and two stop until an operator looks", async ({
  onTestFinished,
}) => {
  const world = await createWorld({ ...PATIENT, BOWRN_TICK_MS: "10" }, { onTestFinished });
  const { horizon, ledger, sponsor } = world;
  const { url } = await world.start();
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  let repays = 0;
  horizon.fate = (kind) => {
    if (kind !== "repay") return "normal";
    repays++;
    // The sponsor's line fills up between our check and the ledger.
    if (repays <= 2) ledger.setLimit(sponsor.publicKey(), "5.1");
    setTimeout(() => ledger.setLimit(sponsor.publicKey(), "1000"), 100);
    return "normal";
  };
  ledger.deposit(signer.address, "5");
  await until(() =>
    world.look((store) => store.alarms().some(({ message }) => message.includes("Two repayments"))),
  );
  expect(repays).toBe(2);
  world.look((store) => store.change(1, { allowed: true, retryAt: 0 }));
  await until(async () => (await ledger.account(signer.address))?.sponsoredEntries === 0);
  expect(repays).toBe(3);
});
