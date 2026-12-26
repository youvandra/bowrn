import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { horizonLedger } from "../src/ledger.ts";
import { TESTNET } from "../src/network.ts";
import { randomSigner } from "./support/world.ts";

afterEach(() => {
  vi.useRealTimers();
});

test("a Horizon that takes a request and never answers keeps nobody waiting", async () => {
  const silent = createServer(() => undefined);
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    silent.closeAllConnections();
    silent.close();
  });
  const { port } = silent.address() as AddressInfo;
  const ledger = horizonLedger({ ...TESTNET, horizon: `http://127.0.0.1:${port}` });

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const reads = Promise.allSettled([
    ledger.latest(),
    ledger.account(randomSigner().address),
    ledger.transaction("0".repeat(64)),
    ledger.feePerOperation(),
  ]);
  await vi.advanceTimersByTimeAsync(10_000);
  for (const read of await reads)
    expect(read).toMatchObject({
      status: "rejected",
      reason: { message: "Horizon did not answer in time." },
    });
});
