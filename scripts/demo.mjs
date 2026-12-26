// All of bowrn on this computer, against Stellar's testnet, with throwaway keys: npm run demo
// The first start creates three accounts and buys them test USDC, which takes about half a minute.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";

const API = "http://localhost:4110";
const SITE = "http://localhost:5180";
const TRIES = 60;

const root = join(import.meta.dirname, "..");
const folder = join(root, "data/demo");
const database = join(folder, "bowrn.db");
const SOURCE = "--conditions=bowrn-source";
const script = (name) => join(root, "apps/api/src", name);
const keyFile = (name) => join(folder, `${name}.key`);

const isNew = !existsSync(database);
if (isNew) {
  console.log("Creating three testnet accounts. This happens once.");
  // Left by a first start that did not finish. Without a database, nothing was opened with these keys.
  rmSync(folder, { recursive: true, force: true });
  execFileSync(process.execPath, [SOURCE, script("ctl.ts"), "testnet-keys", folder], { stdio: "inherit" });
}
const sponsor = Keypair.fromSecret(readFileSync(keyFile("sponsor"), "utf8").trim()).publicKey();
const env = {
  ...process.env,
  BOWRN_NETWORK: "testnet",
  BOWRN_SPONSOR: sponsor,
  BOWRN_SPONSOR_KEY_FILE: keyFile("sponsor"),
  BOWRN_FAUCET_KEY_FILE: keyFile("faucet"),
  // A demo that was created before this key existed goes on without it.
  BOWRN_BRIDGE_KEY_FILE: existsSync(keyFile("bridge")) ? keyFile("bridge") : "",
  BOWRN_DATABASE: database,
  BOWRN_WEB_ORIGIN: SITE,
  BOWRN_MAX_COST: "off",
  BOWRN_PORT: new URL(API).port,
  VITE_BOWRN_NETWORK: "testnet",
  VITE_BOWRN_API: API,
  VITE_BOWRN_SPONSOR: sponsor,
  VITE_SITE: SITE,
  // Set here, so an .env.local on this computer does not change the demo.
  VITE_PRIVY_APP_ID: "",
  VITE_KEY_EXPORT: "no",
  VITE_SUPPORT_EMAIL: "",
};
if (isNew) execFileSync(process.execPath, [SOURCE, script("ctl.ts"), "init"], { env, stdio: "inherit" });

const running = [
  spawn(process.execPath, [SOURCE, script("main.ts")], { env, stdio: ["ignore", "ignore", "inherit"] }),
  spawn("npx", ["vite", "--port", new URL(SITE).port, "--strictPort", "--logLevel", "warn"], {
    cwd: join(root, "apps/web"),
    env,
    stdio: ["ignore", "inherit", "inherit"],
    shell: process.platform === "win32",
  }),
];
const stop = (code) => {
  for (const child of running) child.kill();
  process.exit(code);
};
for (const child of running) child.on("exit", () => stop(1));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

const answers = async (url) => (await fetch(url).catch(() => undefined))?.ok;
for (let tries = 0; !((await answers(`${API}/readyz`)) && (await answers(SITE))); tries++) {
  if (tries === TRIES) {
    console.error("bowrn did not start. If the testnet was reset, delete data/demo and try again.");
    stop(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
console.log(`\nbowrn runs at ${SITE}\nOpen ${SITE}/app and press Start. Ctrl+C stops it.`);
