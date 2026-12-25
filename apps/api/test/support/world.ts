import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Bowrn, type Limits } from "@bowrn/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { onTestFinished as afterThisTest } from "vitest";
import { FakeLedger } from "../../../../packages/sdk/test/support/ledger.ts";
import { randomSigner } from "../../../../packages/sdk/test/support/world.ts";
import { readConfig } from "../../src/config.ts";
import type { Log } from "../../src/log.ts";
import { identityOf, startService } from "../../src/service.ts";
import { Store } from "../../src/store.ts";
import { FakeHorizon } from "./horizon.ts";

/** One second stands for 30 days. A ledger closes every 100 ms, so an offer lives 1.2 seconds. */
const IDLE = 1;
/** For tests where the address has to stay as it is until a deposit comes. */
export const PATIENT = { BOWRN_IDLE_SECONDS: "600" };
export const LIMITS: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 1,
};

export interface Running {
  url: string;
  stop(): Promise<void>;
  /** Only for a service in its own process. */
  kill(): Promise<void>;
}

/** A fake network, a sponsor with money and an empty database. Nothing runs until `start` or `spawn`. */
export async function createWorld(
  settings: Record<string, string> = {},
  /** Tests that run at the same time have to pass their own. */
  { sponsorXlm = "1000", onTestFinished = afterThisTest } = {},
) {
  const folder = await mkdtemp(join(tmpdir(), "bowrn-api-"));
  const ledger = new FakeLedger({ ledgerSeconds: 0.1 });
  const horizon = new FakeHorizon(ledger);
  const [sponsor, faucet] = [Keypair.random(), Keypair.random()];
  ledger.fund(sponsor.publicKey(), { xlm: sponsorXlm, usdc: "5" });
  ledger.fund(faucet.publicKey(), { xlm: "100", usdc: "1000" });
  for (const [name, key] of Object.entries({ sponsor, faucet })) {
    await writeFile(join(folder, name), key.secret(), { mode: 0o600 });
  }
  const horizonUrl = await horizon.start();
  const env = {
    BOWRN_NETWORK: "testnet",
    BOWRN_SPONSOR: sponsor.publicKey(),
    BOWRN_SPONSOR_KEY_FILE: join(folder, "sponsor"),
    BOWRN_FAUCET_KEY_FILE: join(folder, "faucet"),
    BOWRN_DATABASE: join(folder, "bowrn.db"),
    BOWRN_HORIZON: horizonUrl,
    BOWRN_PRICE_HORIZON: horizonUrl,
    BOWRN_PORT: "0",
    BOWRN_IDLE_SECONDS: String(IDLE),
    BOWRN_GRACE_SECONDS: "1",
    BOWRN_TICK_MS: "50",
    // Every test calls from the same address. The limits have tests of their own.
    BOWRN_REQUESTS_PER_MINUTE: "100000",
    BOWRN_OFFERS_PER_HOUR: "100000",
    BOWRN_OPENINGS_PER_DAY: "100000",
    ...settings,
  };
  const config = () => readConfig(env);
  Store.create(env.BOWRN_DATABASE, identityOf(config())).close();

  const running = new Set<Running>();
  onTestFinished(async () => {
    for (const service of running) await service.stop();
    await horizon.stop();
    await rm(folder, { recursive: true, force: true });
  });
  const track = (service: Omit<Running, "stop"> & { end: () => Promise<void> }): Running => {
    const { url, kill, end } = service;
    const tracked: Running = {
      url,
      kill,
      stop: async () => {
        if (running.delete(tracked)) await end();
      },
    };
    running.add(tracked);
    return tracked;
  };

  const lines: string[] = [];
  const log: Log = (event, details) => void lines.push(JSON.stringify({ event, ...details }));

  /** Runs the service in this process. */
  const start = async () => {
    const { port, stop } = await startService(config(), log);
    const url = `http://127.0.0.1:${port}`;
    await until(async () => (await fetch(`${url}/readyz`)).ok || horizon.down);
    return track({ url, end: stop, kill: () => Promise.reject(new Error("It shares this process.")) });
  };

  /** Runs the service as its own process, so it can be killed. */
  const spawnService = async () => {
    const main = join(import.meta.dirname, "../../src/main.ts");
    const child = spawn(process.execPath, ["--conditions=bowrn-source", main], {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    let problem = "";
    child.stderr.on("data", (text) => (problem += text));
    const port = await new Promise<number>((resolve, reject) => {
      void exited.then(() => reject(new Error(`The service ended: ${problem}`)));
      createInterface({ input: child.stdout }).on("line", (line) => {
        lines.push(line);
        const { event, port } = JSON.parse(line);
        if (event === "service.started") resolve(port);
      });
    });
    const kill = async () => {
      child.kill("SIGKILL");
      await exited;
    };
    return track({ url: `http://127.0.0.1:${port}`, end: kill, kill });
  };

  const client = (url: string, headers: Record<string, string> = {}) =>
    new Bowrn({ url, sponsor: sponsor.publicKey(), ledger, headers: async () => headers });
  const look = <T>(job: (store: Store) => T): T => {
    const store = Store.open(env.BOWRN_DATABASE);
    try {
      return job(store);
    } finally {
      store.close();
    }
  };
  return { folder, env, config, ledger, horizon, sponsor, lines, start, spawn: spawnService, client, look };
}
export type World = Awaited<ReturnType<typeof createWorld>>;

/** A running service, a client, and one open address. */
export async function createOpened(settings?: Record<string, string>) {
  const world = await createWorld(settings);
  const service = await world.start();
  const bowrn = world.client(service.url);
  const signer = randomSigner();
  const account = await bowrn.open({ signer, limits: LIMITS });
  const { address } = signer;
  const stateIs = (state: string) =>
    until(async () => (await account.status().catch(() => undefined))?.state === state);
  return { ...world, service, bowrn, signer, account, address, stateIs };
}

export async function until(condition: () => Promise<boolean> | boolean, timeoutMs = 20_000) {
  const end = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > end) throw new Error(`Waited ${timeoutMs} ms for: ${condition}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
