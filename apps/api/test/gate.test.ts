import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { createWorld, LIMITS, PATIENT, until, type World } from "./support/world.ts";

const open = (world: World, url: string) =>
  world.client(url).open({ signer: randomSigner(), limits: LIMITS });
const openings = async (url: string) =>
  ((await (await fetch(`${url}/v1/status`)).json()) as { openings: string }).openings;

test.concurrent("50 places are 50 places", async ({ onTestFinished }) => {
  const world = await createWorld({ ...PATIENT, BOWRN_MAX_OPEN: "2" }, { onTestFinished });
  const { url } = await world.start();
  const first = await open(world, url);
  await open(world, url);
  await expect(open(world, url)).rejects.toMatchObject({ code: "capacity_full", retryable: true });
  expect(await openings(url)).toBe("full");
  // A place comes back when its address is paid for.
  world.ledger.deposit(first.address, "5");
  await first.waitUntilActive();
  await open(world, url);
});

test.concurrent("a day has a limit of its own", async ({ onTestFinished }) => {
  const world = await createWorld({ ...PATIENT, BOWRN_MAX_PER_DAY: "1" }, { onTestFinished });
  const { url } = await world.start();
  const account = await open(world, url);
  world.ledger.deposit(account.address, "5");
  await account.waitUntilActive();
  await expect(open(world, url)).rejects.toMatchObject({ code: "capacity_full" });
});

test.concurrent("the stop switch blocks openings and nothing else", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const account = await open(world, url);
  world.look((store) => store.setMeta("stopped", "yes"));
  await expect(open(world, url)).rejects.toMatchObject({ code: "paused" });
  world.ledger.deposit(account.address, "5");
  expect((await account.waitUntilActive()).state).toBe("active");
  world.look((store) => store.setMeta("stopped", "no"));
  await open(world, url);
});

test.concurrent.for([
  ["0.1437500", "accepting"],
  ["0.1437600", "paused"],
  [undefined, "paused"],
] as const)("at a price of %s openings are %s", async ([price, expected], { onTestFinished }) => {
  const world = await createWorld({}, { onTestFinished });
  world.horizon.price = price;
  const { url } = await world.start();
  expect(await openings(url)).toBe(expected);
});

test.concurrent("openings stop before the sponsor runs out of XLM", async ({ onTestFinished }) => {
  const world = await createWorld({}, { sponsorXlm: "22", onTestFinished });
  const { url } = await world.start();
  await expect(open(world, url)).rejects.toMatchObject({ code: "paused" });
});

test.concurrent("nothing opens while the ledger cannot be read, and it is not ready", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  world.horizon.down = true;
  const { url } = await world.start();
  expect((await fetch(`${url}/healthz`)).status).toBe(200);
  expect((await fetch(`${url}/readyz`)).status).toBe(503);
  await expect(open(world, url)).rejects.toMatchObject({ code: "unavailable" });
  world.horizon.down = false;
  await until(async () => (await fetch(`${url}/readyz`)).ok);
  await open(world, url);
});

test.concurrent("asking often whether it is ready does not keep the disk busy", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const checkedAt = () => world.look((store) => store.meta("checkedAt"));
  const before = checkedAt();
  expect(before).toBeDefined();
  const answers = await Promise.all(Array.from({ length: 50 }, () => fetch(`${url}/readyz`)));
  expect(answers.every(({ ok }) => ok)).toBe(true);
  expect(checkedAt()).toBe(before);
});

test.concurrent("twenty equal requests open one address", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => world.client(url).open({ signer, limits: LIMITS })),
  );
  expect(results.some(({ status }) => status === "fulfilled")).toBe(true);
  expect(world.look((store) => store.places(0))).toEqual({ open: 1, recent: 1 });
  expect(world.ledger.coveredBy(world.sponsor.publicKey())).toEqual([signer.address]);
});

test.concurrent("different people can open at the same moment", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  await Promise.all(Array.from({ length: 4 }, () => open(world, url)));
  expect(world.look((store) => store.places(0).open)).toBe(4);
});
