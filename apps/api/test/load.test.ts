import type { AddressInfo } from "node:net";
import type { Account } from "@bowrn/sdk";
import { expect, onTestFinished, test, vi } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { Access } from "../src/access.ts";
import { horizonChain } from "../src/chain.ts";
import { Desk } from "../src/desk.ts";
import { createApi } from "../src/http.ts";
import { Store } from "../src/store.ts";
import { createWorld, LIMITS } from "./support/world.ts";

const TICK = 5_000;

// The clock is moved by hand, one real round of work for every five seconds.
test("50 addresses for an hour, then ten minutes without Horizon", async () => {
  const world = await createWorld({
    BOWRN_TICK_MS: String(TICK),
    BOWRN_IDLE_SECONDS: "2592000",
    BOWRN_MAX_PER_DAY: "50",
  });
  const { config, ledger, horizon, env } = world;
  const store = Store.open(env.BOWRN_DATABASE);
  const desk = new Desk({
    config: config(),
    store,
    chain: horizonChain(config().network),
    backup: undefined,
    log: () => undefined,
  });
  const api = createApi({
    config: config(),
    access: new Access(config(), store),
    desk,
    faucet: undefined,
    bridge: undefined,
    log: () => undefined,
  });
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    vi.useRealTimers();
    api.closeAllConnections();
    api.close();
    store.close();
  });

  await desk.cycle();
  const bowrn = world.client(`http://127.0.0.1:${(api.address() as AddressInfo).port}`);
  const accounts: Account[] = [];
  for (let i = 0; i < 50; i++) accounts.push(await bowrn.open({ signer: randomSigner(), limits: LIMITS }));
  await expect(bowrn.open({ signer: randomSigner(), limits: LIMITS })).rejects.toMatchObject({
    code: "capacity_full",
  });

  vi.useFakeTimers({ toFake: ["Date"] });
  const pass = async (seconds: number, work: () => Promise<unknown>) => {
    for (let spent = 0; spent < seconds; spent += TICK / 1000) {
      vi.setSystemTime(Date.now() + TICK);
      await work();
    }
  };
  horizon.calls = 0;
  // Everyone keeps a page open that asks for the status too.
  await pass(3_600, async () => {
    await desk.cycle();
    await Promise.all(accounts.map(({ address }) => desk.status(address)));
  });
  expect(horizon.calls).toBeLessThan(1_500);
  expect(store.covered()).toHaveLength(50);

  horizon.down = true;
  for (const { address } of accounts) ledger.deposit(address, "5");
  await pass(600, () => desk.cycle().catch(() => undefined));
  expect(() => desk.requireReady()).toThrow();
  expect(store.covered().every(({ burned }) => burned === 0)).toBe(true);
  horizon.down = false;
  await pass(60, () => desk.cycle());
  expect(ledger.coveredBy(world.sponsor.publicKey())).toEqual([]);
  expect(store.alarms()).toEqual([]);
}, 60_000);
