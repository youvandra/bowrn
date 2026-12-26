import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { expect, type TestContext, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { readConfig } from "../src/config.ts";
import { createStorage, Outside } from "./support/outside.ts";
import { createWorld, LIMITS, PATIENT, until } from "./support/world.ts";

async function createCopiedWorld({ onTestFinished }: Pick<TestContext, "onTestFinished">) {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { storage, settings, open } = await createStorage(world.folder);
  onTestFinished(() => storage.stop());
  Object.assign(world.env, settings);
  let sent = 0;
  world.horizon.onSubmit = (kind, moment) => {
    if (kind === "open" && moment === "arrived") sent++;
  };
  const openings = async (url: string) => (await (await fetch(`${url}/v1/status`)).json()).openings;
  const hasAlarm = (name: string) => world.look((store) => store.alarms().some(({ key }) => key === name));
  return { ...world, storage, open, openings, hasAlarm, sent: () => sent };
}

test.concurrent("the last copy before an opening brings the address back on a new server", async ({
  onTestFinished,
}) => {
  const world = await createCopiedWorld({ onTestFinished });
  const { env, ledger, horizon, folder, storage } = world;
  const signer = randomSigner();
  let copies = 0;
  // From here on the storage takes nothing, so the drill has only what was copied before the opening.
  horizon.onSubmit = (kind, moment) => {
    if (kind !== "open" || moment !== "arrived") return;
    copies = storage.received.length;
    storage.down = true;
  };
  const service = await world.spawn();
  await until(async () => (await fetch(`${service.url}/readyz`)).ok);
  await world.client(service.url).open({ signer, limits: LIMITS });
  expect(copies).toBe(2);
  expect(storage.received).toHaveLength(2);
  const last = storage.received.at(-1);
  expect(last?.path).toMatch(/^\/bucket\/testnet\/\d{4}-\d\d-\d\dT[\d.-]+Z\.db\.age$/);
  expect(last?.authorization).toContain("AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/");
  expect(last?.body.subarray(0, 21).toString()).toBe("age-encryption.org/v1");
  expect(last?.body.includes(signer.address)).toBe(false);

  await service.kill();
  for (const end of ["", "-wal", "-shm", ".lock"]) await rm(env.BOWRN_DATABASE + end, { force: true });
  await world.open(env.BOWRN_DATABASE);
  expect(world.look((store) => [store.isIntact(), store.loan(1).address, store.loan(1).origin])).toEqual([
    true,
    signer.address,
    undefined,
  ]);
  expect((await readdir(folder)).filter((name) => name.endsWith(".copy"))).toEqual([]);

  ledger.deposit(signer.address, "5");
  await world.spawn();
  await until(async () => (await ledger.account(signer.address))?.sponsoredEntries === 0);
});

test.concurrent("nothing opens while copies fail, and deposits are still settled", async ({
  onTestFinished,
}) => {
  const world = await createCopiedWorld({ onTestFinished });
  const { storage, ledger } = world;
  const [first, second] = [randomSigner(), randomSigner()];
  const { url } = await world.start();
  await world.client(url).open({ signer: first, limits: LIMITS });
  expect(world.sent()).toBe(1);

  storage.down = true;
  await expect(world.client(url).open({ signer: second, limits: LIMITS })).rejects.toThrow();
  expect(world.sent()).toBe(1);
  expect(await world.openings(url)).toBe("paused");
  expect(world.hasAlarm("backup")).toBe(true);
  expect(await ledger.account(second.address)).toBeUndefined();
  ledger.deposit(first.address, "5");
  await until(async () => (await ledger.account(first.address))?.sponsoredEntries === 0);
});

test.concurrent("an opening without a copy is not sent after a crash either", async ({ onTestFinished }) => {
  const world = await createCopiedWorld({ onTestFinished });
  const { storage } = world;
  const signer = randomSigner();
  const service = await world.spawn();
  await until(async () => (await world.openings(service.url)) === "accepting");
  storage.down = true;
  const opening = world
    .client(service.url)
    .open({ signer, limits: LIMITS })
    .catch(() => undefined);
  await until(() => world.look((store) => store.pendingSends().length === 1));
  await service.kill();
  await opening;

  const again = await world.spawn();
  await until(() => world.look((store) => store.loan(1).state === "not_opened"));
  expect(world.sent()).toBe(0);
  await again.stop();
  storage.down = false;
  const { url } = await world.spawn();
  await until(async () => (await world.openings(url)) === "accepting");
  await world.client(url).open({ signer, limits: LIMITS });
  expect(world.sent()).toBe(1);
});

test.concurrent("a monitor outside hears that it works, each new alarm, and silence", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const monitor = new Outside();
  onTestFinished(() => monitor.stop());
  const url = await monitor.start();
  Object.assign(world.env, { BOWRN_PULSE_URL: `${url}/id/`, BOWRN_ALARM_URL: `${url}/alarm/` });
  const heard = (check: string) =>
    monitor.received
      .filter(({ path }) => path.startsWith(check))
      .map(({ path, body }) => [path, body.toString().split("\nRun")[0]]);
  await world.start();
  await until(() => heard("/alarm").length === 1);
  const raise = (key: string) => world.look((store) => store.raise(key, "with a hash", 1));
  raise("first");
  await until(() => heard("/alarm").length === 2);
  raise("second");
  await until(() => heard("/alarm").length === 4);
  expect(heard("/alarm")).toEqual([
    ["/alarm", ""],
    ["/alarm/fail", "first"],
    ["/alarm", ""],
    ["/alarm/fail", "first\nsecond"],
  ]);
  // The check that listens for silence never turns bad because of an alarm, or it could not call any more.
  expect(new Set(heard("/id").map(([path]) => path))).toEqual(new Set(["/id"]));
  const before = monitor.received.length;
  world.horizon.down = true;
  await until(() => world.lines.some((line) => line.includes("cycle.failed")));
  raise("third");
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(monitor.received).toHaveLength(before);
});

test.concurrent("a deposit that cannot be settled raises an alarm", async ({ onTestFinished }) => {
  const world = await createWorld({ ...PATIENT, BOWRN_TICK_MS: "10" }, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  world.horizon.fate = (kind) => (kind === "repay" ? "before" : "normal");
  world.ledger.deposit(signer.address, "5");
  const alarm = () => world.look((store) => store.alarms().find(({ key }) => key === "loan:1"));
  await until(() => alarm() !== undefined);
  world.horizon.fate = () => "normal";
  await until(async () => (await world.ledger.account(signer.address))?.sponsoredEntries === 0);
  await until(() => alarm() === undefined);
});

test.concurrent("a deposit that waits for the sponsor raises an alarm", async ({ onTestFinished }) => {
  const world = await createWorld({ ...PATIENT, BOWRN_TICK_MS: "10" }, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  world.ledger.setAuthorized(world.sponsor.publicKey(), false);
  world.ledger.deposit(signer.address, "5");
  await until(() =>
    world.look((store) => store.alarms().some(({ message }) => /needs a repay/.test(message))),
  );
  world.ledger.setAuthorized(world.sponsor.publicKey(), true);
  await until(async () => (await world.ledger.account(signer.address))?.sponsoredEntries === 0);
});

test.concurrent("a sponsor that runs low raises an alarm before openings stop", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished, sponsorXlm: "35" });
  const { url } = await world.start();
  await until(() => world.look((store) => store.alarms().some(({ key }) => key === "treasury")));
  expect((await (await fetch(`${url}/v1/status`)).json()).openings).toBe("accepting");
});

test.concurrent("refuses copies that would not protect anything", async ({ onTestFinished }) => {
  const { env, folder } = await createWorld({}, { onTestFinished });
  const { storage, settings } = await createStorage(folder);
  onTestFinished(() => storage.stop());
  const read = (change: Record<string, string>) => () => readConfig({ ...env, ...settings, ...change });
  expect(read({})().backup?.recipient).toMatch(/^age1/);
  expect(read({ BOWRN_BACKUP_RECIPIENT: "" })).toThrow(/belong together/);
  expect(read({ BOWRN_BACKUP_RECIPIENT: "AGE-SECRET-KEY-1ABC" })).toThrow(/holds a secret key/);
  expect(read({ BOWRN_BACKUP_RECIPIENT: "age1nonsense" })).toThrow(/not a public age key/);
  expect(read({ BOWRN_BACKUP_KEY_FILE: join(folder, "sponsor") })).toThrow(/access key id/);
  expect(() => readConfig({ ...env, BOWRN_NETWORK: "mainnet" })).toThrow(/copies outside[\s\S]*has to hear/);
});
