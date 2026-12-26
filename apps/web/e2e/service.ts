import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";

const SOURCE = "--conditions=bowrn-source";
const script = (name: string) => join(import.meta.dirname, "../../api/src", name);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The real service on the real testnet, with a new sponsor, for as long as a test needs it. */
export async function startService(port: number, webOrigin: string) {
  const folder = await mkdtemp(join(tmpdir(), "bowrn-e2e-"));
  execFileSync(process.execPath, [SOURCE, script("ctl.ts"), "testnet-keys", folder]);
  const publicKeyOf = async (name: string) =>
    Keypair.fromSecret((await readFile(join(folder, name), "utf8")).trim()).publicKey();
  const sponsor = await publicKeyOf("sponsor.key");
  const shop = await publicKeyOf("faucet.key");
  const env = {
    ...process.env,
    BOWRN_NETWORK: "testnet",
    BOWRN_SPONSOR: sponsor,
    BOWRN_SPONSOR_KEY_FILE: join(folder, "sponsor.key"),
    BOWRN_FAUCET_KEY_FILE: join(folder, "faucet.key"),
    BOWRN_BRIDGE_KEY_FILE: join(folder, "bridge.key"),
    BOWRN_DATABASE: join(folder, "bowrn.db"),
    BOWRN_WEB_ORIGIN: webOrigin,
    BOWRN_MAX_COST: "off",
    BOWRN_PORT: String(port),
  };
  execFileSync(process.execPath, [SOURCE, script("ctl.ts"), "init"], { env });
  const running = spawn(process.execPath, [SOURCE, script("main.ts")], {
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const url = `http://127.0.0.1:${port}`;
  const stop = async () => {
    running.kill("SIGTERM");
    await rm(folder, { recursive: true });
  };
  for (let tries = 0; !(await fetch(`${url}/readyz`).catch(() => undefined))?.ok; tries++) {
    if (tries >= 60) await stop();
    assert.ok(tries < 60, "the service did not start");
    await pause(500);
  }
  return { url, sponsor, shop, stop };
}

/** What the website needs to know about the service, as its build reads it. */
export const settingsFor = (service: { url: string; sponsor: string }) => ({
  VITE_BOWRN_NETWORK: "testnet",
  VITE_BOWRN_API: service.url,
  VITE_BOWRN_SPONSOR: service.sponsor,
  VITE_PRIVY_APP_ID: "",
});

const started = Date.now();
export const pass = (claim: string, seen: string) =>
  console.log(`PASS ${claim} [${seen}] ${Math.round((Date.now() - started) / 1000)} s`);
