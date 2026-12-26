// The wallet, the service and Stellar's testnet, all real, used by clicking. With throwaway keys.
// Run it with `npm run test:testnet:web` from the root. It takes about a minute.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TESTNET } from "@bowrn/sdk";
import { chromium } from "@playwright/test";
import { Horizon, Keypair } from "@stellar/stellar-sdk";
import { createServer } from "vite";

const API = "http://127.0.0.1:4198";
const WEB_PORT = 5198;
const started = Date.now();
const pass = (claim: string, seen: string) =>
  console.log(`PASS ${claim} [${seen}] ${Math.round((Date.now() - started) / 1000)} s`);

const folder = await mkdtemp(join(tmpdir(), "bowrn-web-e2e-"));
const api = (name: string) => join(import.meta.dirname, "../../api/src", name);
const node = ["--conditions=bowrn-source"];
execFileSync(process.execPath, [...node, api("ctl.ts"), "testnet-keys", folder]);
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
  BOWRN_DATABASE: join(folder, "bowrn.db"),
  BOWRN_WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
  BOWRN_MAX_COST: "off",
  BOWRN_PORT: "4198",
};
execFileSync(process.execPath, [...node, api("ctl.ts"), "init"], { env });

const service: ChildProcess = spawn(process.execPath, [...node, api("main.ts")], {
  env,
  stdio: ["ignore", "ignore", "inherit"],
});
Object.assign(process.env, {
  VITE_BOWRN_NETWORK: "testnet",
  VITE_BOWRN_API: API,
  VITE_BOWRN_SPONSOR: sponsor,
  VITE_PRIVY_APP_ID: "",
});
const web = await createServer({
  root: join(import.meta.dirname, ".."),
  server: { port: WEB_PORT, strictPort: true },
  logLevel: "error",
});
const browser = await chromium.launch({ channel: "chrome" });

try {
  await web.listen();
  for (let tries = 0; !(await fetch(`${API}/readyz`).catch(() => undefined))?.ok; tries++) {
    assert.ok(tries < 60, "the service did not start");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && console.log(`console: ${message.text()}`));
  page.on("requestfailed", (request) =>
    console.log(`lost: ${request.method()} ${new URL(request.url()).host}`),
  );
  const press = (name: string | RegExp) => page.getByRole("button", { name }).click();
  const title = (name: string) => page.getByRole("heading", { name }).waitFor();

  await page.goto(`http://localhost:${WEB_PORT}/app`);
  await press("Start");
  await press("Agree and Open");
  await title("Receive USDC");
  const secret = await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"));
  const address = Keypair.fromSecret(secret ?? "").publicKey();
  const horizon = new Horizon.Server(TESTNET.horizon);
  const fresh = await horizon.loadAccount(address);
  assert.equal(fresh.balances.find(({ asset_type }) => asset_type === "native")?.balance, "0.0000000");
  pass("an address opens with no XLM on it", address);

  await page.getByRole("link", { name: "Back" }).click();
  await press("Send Test USDC");
  await page.getByText("4.75").first().waitFor();
  await page.getByRole("link", { name: "Send", exact: true }).waitFor();
  pass("the first deposit pays the fee and shows without a reload", "5 USDC became 4.75");

  await page.getByRole("link", { name: "Send", exact: true }).click();
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("2");
  await page.getByLabel("Memo", { exact: true }).fill("order 42");
  await press("Review");
  await press("Send 2.00 USDC");
  await title("2.00 USDC sent");
  const { records } = await horizon.payments().forAccount(address).order("desc").limit(1).call();
  const payment = await records[0]?.transaction();
  assert.equal(payment?.memo, "order 42");
  pass("a payment with a memo arrives", payment?.hash ?? "");

  await page.getByRole("link", { name: "Go Home" }).click();
  await page.getByText("2.75").first().waitFor();
  await page.getByText("−2.00 USDC").waitFor();
  pass("the wallet shows what Stellar recorded", "2.75 left, payment listed");
} catch (error) {
  const shown = await browser.contexts()[0]?.pages()[0]?.locator("body").innerText();
  console.log(`The screen showed:\n${shown}`);
  throw error;
} finally {
  await browser.close();
  await web.close();
  service.kill("SIGTERM");
  await rm(folder, { recursive: true });
}
