// The real service on Stellar's testnet, with throwaway keys and seconds instead of days. On the way it is killed, its
// database is deleted, and it goes on from the last encrypted copy. BOWRN_RELEASE names a built release to test instead.
// Run it with `npm run test:testnet:api`. It takes about three minutes, because an offer lives for one.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { type AddressStatus, Bowrn, type Invoice, type Limits, type Signer, TESTNET } from "@bowrn/sdk";
import { Horizon, Keypair } from "@stellar/stellar-sdk";
import { createStorage } from "../test/support/outside.ts";

const limits: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 20,
};
const horizon = new Horizon.Server(TESTNET.horizon);
const folder = await mkdtemp(join(tmpdir(), "bowrn-api-e2e-"));
const release = process.env.BOWRN_RELEASE;
const source = (name: string) =>
  release ? join(release, "api", name.replace(".ts", ".js")) : join(import.meta.dirname, "../src", name);
const started = Date.now();
const pass = (claim: string, seen: string) =>
  console.log(`PASS ${claim} [${seen}] ${Math.round((Date.now() - started) / 1000)} s`);

const keyOf = async (name: string) => Keypair.fromSecret((await readFile(join(folder, name), "utf8")).trim());
const run = (file: string, args: string[], env: NodeJS.ProcessEnv) =>
  execFileSync(process.execPath, ["--conditions=bowrn-source", source(file), ...args], {
    env,
    encoding: "utf8",
  });

run("ctl.ts", ["testnet-keys", folder], process.env);
const sponsor = await keyOf("sponsor.key");
const { storage, settings, open: restoreTo } = await createStorage(folder);
const env = {
  ...process.env,
  BOWRN_NETWORK: "testnet",
  BOWRN_SPONSOR: sponsor.publicKey(),
  BOWRN_SPONSOR_KEY_FILE: join(folder, "sponsor.key"),
  BOWRN_FAUCET_KEY_FILE: join(folder, "faucet.key"),
  BOWRN_DATABASE: join(folder, "bowrn.db"),
  BOWRN_PORT: "4196",
  BOWRN_IDLE_SECONDS: "20",
  BOWRN_GRACE_SECONDS: "5",
  ...settings,
};
run("ctl.ts", ["init"], env);

let service: ChildProcess | undefined;
async function start() {
  const child = spawn(process.execPath, ["--conditions=bowrn-source", source("main.ts")], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  service = child;
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    if (/alarm|failed|unreadable|unclear/.test(line)) console.log(line);
  });
  await until(async () => (await fetch("http://127.0.0.1:4196/readyz").catch(() => undefined))?.ok === true);
}
async function until(condition: () => Promise<boolean>, seconds = 150) {
  const end = Date.now() + seconds * 1000;
  while (!(await condition())) {
    assert.ok(Date.now() < end, `waited ${seconds} s for ${condition}`);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

const bowrn = new Bowrn({ url: "http://127.0.0.1:4196", sponsor: sponsor.publicKey() });
async function open() {
  const key = Keypair.random();
  const signer: Signer = { address: key.publicKey(), sign: async (hash) => key.sign(hash) };
  const account = await bowrn.open({ signer, limits });
  const reach = async (state: AddressStatus["state"]) => {
    let status: AddressStatus | undefined;
    await until(async () => {
      status = await account.status().catch(() => undefined);
      return status?.state === state;
    });
    return status as AddressStatus;
  };
  return { account, reach };
}

async function used({ account, reach }: Awaited<ReturnType<typeof open>>) {
  await bowrn.sendTestUsdc(account.address);
  // The deposit is on the ledger now, and the server is lost before or while it settles it.
  const lost = service;
  assert.ok(lost);
  lost.kill("SIGKILL");
  await once(lost, "exit");
  for (const end of ["", "-wal", "-shm", ".lock"]) await rm(env.BOWRN_DATABASE + end, { force: true });
  await restoreTo(env.BOWRN_DATABASE);
  await start();
  const { usdc, xlm, events } = await reach("active");
  assert.deepEqual({ usdc, xlm }, { usdc: "4.7500000", xlm: "1.6000000" });
  pass("a deposit pays the fee, after the database is lost and restored", events.at(-1)?.hash ?? "");
}
/** Three invoices of one address: paid in full, paid short and taken as it is, and never paid. */
async function invoices({ account }: Awaited<ReturnType<typeof open>>) {
  const paid = await account.createInvoice({ amount: "5" });
  const short = await account.createInvoice({ amount: "6" });
  const ignored = await account.createInvoice({ amount: "7", payWithinSeconds: 20 });
  const reach = async ({ address }: Invoice, state: Invoice["state"]) => {
    let seen: Invoice | undefined;
    await until(async () => {
      seen = await bowrn.invoice(address).catch(() => undefined);
      return seen?.state === state;
    });
    return seen?.hash ?? address;
  };
  await bowrn.sendTestUsdc(paid.address);
  pass("an invoice that is paid goes on to its payee", await reach(paid, "paid"));
  await bowrn.sendTestUsdc(short.address);
  const { status, hash } = await account.closeInvoice(short.address);
  assert.equal(status, "confirmed");
  await reach(short, "taken");
  pass("an invoice that is paid short is taken by its payee", hash);
  pass("an invoice that is never paid closes", await reach(ignored, "closed"));
  // 4.75 were there, and 5 came from each of the two.
  await until(async () => (await account.status()).usdc === "14.7500000");
}
async function unused({ reach }: Awaited<ReturnType<typeof open>>) {
  await reach("frozen");
  const { events } = await reach("closed");
  pass("an unused address is paused and closed", events.at(-1)?.hash ?? "");
}
async function generous({ account, reach }: Awaited<ReturnType<typeof open>>) {
  // Friendbot pays an address that exists already as well.
  await horizon.friendbot(account.address).call();
  const { xlm, events } = await reach("active");
  // The handover adds 0.5 XLM.
  assert.equal(xlm, "10000.5000000");
  pass("an address with XLM of its own is handed over whole", events.at(-1)?.hash ?? "");
}

try {
  await start();
  const [first, second, third] = [await open(), await open(), await open()];
  pass("three addresses open", first.account.address);
  await Promise.all([used(first).then(() => invoices(first)), unused(second), generous(third)]);
  await until(async () => (await horizon.loadAccount(sponsor.publicKey())).num_sponsoring === 0);
  pass("the sponsor covers nobody any more", "num_sponsoring 0");
  const status = run("ctl.ts", ["status"], env);
  assert.doesNotMatch(status, /ALARM|DAMAGED|sending/);
  const last = service as ChildProcess | undefined;
  assert.ok(last);
  last.kill("SIGTERM");
  await once(last, "exit");
  assert.equal(last.exitCode, 0);
  pass("no alarm is left and it stops cleanly", "exit 0");
} finally {
  service?.kill("SIGKILL");
  await storage.stop();
  await rm(folder, { recursive: true });
}
