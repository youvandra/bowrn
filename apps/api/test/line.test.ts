import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { createWorld, LIMITS, PATIENT } from "./support/world.ts";

test.concurrent("20 addresses asked for at the same moment all open", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const opened = await Promise.allSettled(
    Array.from({ length: 20 }, () => world.client(url).open({ signer: randomSigner(), limits: LIMITS })),
  );
  expect(opened.filter(({ status }) => status === "rejected")).toEqual([]);
  expect(world.look((store) => store.places(0))).toEqual({ open: 20, recent: 20 });
  expect(world.ledger.coveredBy(world.sponsor.publicKey())).toHaveLength(20);
});

test.concurrent("someone who asks and leaves holds up the others for one turn", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const signer = { ...randomSigner(), sign: () => Promise.reject(new Error("The page was closed.")) };
  await expect(world.client(url).open({ signer, limits: LIMITS })).rejects.toThrow("closed");
  const start = performance.now();
  await world.client(url).open({ signer: randomSigner(), limits: LIMITS });
  expect(performance.now() - start).toBeLessThan(12_000);
});
