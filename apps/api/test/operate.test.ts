import { execFile } from "node:child_process";
import { chmod, copyFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { readConfig } from "../src/config.ts";
import { createWorld, LIMITS, PATIENT, until, type World } from "./support/world.ts";

const run = promisify(execFile);
const ctl = async ({ env }: World, ...args: string[]) => {
  const program = join(import.meta.dirname, "../src/ctl.ts");
  const { stdout } = await run(process.execPath, ["--conditions=bowrn-source", program, ...args], {
    env: { ...process.env, ...env },
  });
  return stdout;
};

test.concurrent("a lost server comes back from its backup and settles a deposit", async ({
  onTestFinished,
}) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { env, ledger, folder } = world;
  const service = await world.spawn();
  const signer = randomSigner();
  await until(async () => (await fetch(`${service.url}/readyz`)).ok);
  await world.client(service.url).open({ signer, limits: LIMITS });
  const backup = join(folder, "backup.db");
  await ctl(world, "backup", backup);
  expect((await stat(backup)).mode & 0o777).toBe(0o600);

  await service.kill();
  for (const end of ["", "-wal", "-shm", ".lock"]) await rm(env.BOWRN_DATABASE + end, { force: true });
  await expect(world.spawn()).rejects.toThrow(/no database/);
  await copyFile(backup, env.BOWRN_DATABASE);
  expect(await ctl(world, "status")).toMatch(/intact[\s\S]*waiting/);
  ledger.deposit(signer.address, "5");
  await world.spawn();
  await until(async () => (await ledger.account(signer.address))?.sponsoredEntries === 0);
});

test.concurrent("an empty database in place of a lost one raises an alarm", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const service = await world.start();
  const { address } = await world.client(service.url).open({ signer: randomSigner(), limits: LIMITS });
  await service.stop();
  for (const end of ["", "-wal", "-shm"]) await rm(world.env.BOWRN_DATABASE + end, { force: true });
  await ctl(world, "init");
  expect(await ctl(world, "reconcile")).toContain(`only on the ledger     ${address}`);
  await world.start();
  await until(() => world.look((store) => store.alarms().some(({ key }) => key === "strangers")));
});

test.concurrent("two services never share a database, and a stop frees it", async ({ onTestFinished }) => {
  const world = await createWorld({}, { onTestFinished });
  const service = await world.start();
  await expect(world.spawn()).rejects.toThrow(/Another bowrn service/);
  await service.stop();
  await world.spawn();
});

test.concurrent("operators can stop, start, and see it", async ({ onTestFinished }) => {
  const world = await createWorld({}, { onTestFinished });
  await ctl(world, "stop");
  expect(await ctl(world, "status")).toContain("stopped by an operator");
  await ctl(world, "start");
  expect(await ctl(world, "status")).toContain("allowed");
  await ctl(world, "invite", "Me@Example.com");
  expect(world.look((store) => [store.invited(), store.isInvited("me@example.com")])).toEqual([1, true]);
  await ctl(world, "uninvite", "me@example.com");
  await expect(ctl(world, "uninvite", "me@example.com")).rejects.toThrow(/no such invitation/);
  await expect(ctl(world, "init")).rejects.toThrow(/exists already/);
});

test.concurrent("refuses to start with the wrong setup", async ({ onTestFinished }) => {
  const { env, folder } = await createWorld({}, { onTestFinished });
  const read = (change: Record<string, string>) => () => readConfig({ ...env, ...change });
  expect(read({ BOWRN_NETWORK: "mainnet" })).toThrow(/Mainnet is refused/);
  expect(read({ BOWRN_NETWORK: "mainnet", BOWRN_WEB_ORIGIN: "*" })).toThrow(/has to name one website/);
  expect(read({ BOWRN_SPONSOR: Keypair.random().publicKey() })).toThrow(/does not belong/);
  expect(read({ BOWRN_MAX_OPEN: "0" })).toThrow(/BOWRN_MAX_OPEN/);
  expect(read({ BOWRN_WEB_ORIGIN: "", BOWRN_MAX_COST: "" })()).toMatchObject({
    webOrigin: undefined,
    maxCost: "0.23",
  });
  // One network address may open 10 a day on the testnet, which must not be all there are.
  const empty = { BOWRN_OPENINGS_PER_DAY: "", BOWRN_MAX_PER_DAY: "", BOWRN_MAX_OPEN: "" };
  const { limits, maxPerDay, maxOpen } = read(empty)();
  expect(maxPerDay).toBeGreaterThanOrEqual(10 * limits.openingsPerDay);
  expect(maxOpen).toBeGreaterThan(maxPerDay);
  await chmod(join(folder, "sponsor"), 0o644);
  expect(read({})).toThrow(/Other users can read/);
});

test.concurrent("the log names no address, key or signature", async ({ onTestFinished }) => {
  const world = await createWorld(PATIENT, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  await world.client(url).open({ signer, limits: LIMITS });
  world.ledger.deposit(signer.address, "5");
  await until(async () => (await world.ledger.account(signer.address))?.sponsoredEntries === 0);
  await until(() => world.lines.some((line) => line.includes("loan.active")));
  const text = world.lines.join("\n");
  expect(text).not.toContain(signer.address);
  expect(text).not.toMatch(/\bS[A-D][A-Z2-7]{54}\b|AAAA/);
});
