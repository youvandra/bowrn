// The wallet, the service and Stellar's testnet, all real, used by clicking. With throwaway keys.
// Run it with `npm run test:testnet:web` from the root. It takes about a minute.
import assert from "node:assert/strict";
import { join } from "node:path";
import { TESTNET } from "@bowrn/sdk";
import { chromium } from "@playwright/test";
import { Horizon, Keypair } from "@stellar/stellar-sdk";
import { createServer } from "vite";
import { pass, settingsFor, startService } from "./service.ts";

const WEB_PORT = 5198;
const service = await startService(4198, `http://localhost:${WEB_PORT}`);
const { shop } = service;
Object.assign(process.env, settingsFor(service));
const web = await createServer({
  root: join(import.meta.dirname, ".."),
  server: { port: WEB_PORT, strictPort: true },
  logLevel: "error",
});
const browser = await chromium.launch({ channel: "chrome" });

try {
  await web.listen();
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
  await press("Agree & Open");
  await page.getByText("waiting for its first deposit").waitFor();
  const secret = await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"));
  const address = Keypair.fromSecret(secret ?? "").publicKey();
  const horizon = new Horizon.Server(TESTNET.horizon);
  const fresh = await horizon.loadAccount(address);
  assert.equal(fresh.balances.find(({ asset_type }) => asset_type === "native")?.balance, "0.0000000");
  pass("an address opens with no XLM on it", address);

  await press("Get 5 Test USDC");
  await page.getByText("4.75").first().waitFor();
  await page.getByRole("link", { name: "Send", exact: true }).waitFor();
  pass("the first deposit pays the fee and shows without a reload", "5 USDC became 4.75");

  await page.getByRole("link", { name: "Send", exact: true }).click();
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("2");
  await press("Add a Memo");
  await page.getByLabel("Memo", { exact: true }).fill("order 42");
  await press("Review");
  await press("Send 2.00 USDC");
  await title("2.00 USDC sent");
  const { records } = await horizon.payments().forAccount(address).order("desc").limit(1).call();
  const payment = await records[0]?.transaction();
  assert.equal(payment?.memo, "order 42");
  pass("a payment with a memo arrives", payment?.hash ?? "");

  await page.getByRole("link", { name: "Done" }).click();
  await page.getByText("2.75").first().waitFor();
  await page.getByText("−2.00 USDC").waitFor();
  assert.equal(await page.getByText("−0.25 USDC").count(), 1);
  pass("the wallet shows what Stellar recorded", "2.75 left, payment listed");

  await page.getByRole("link", { name: "Settings" }).first().click();
  await page.getByRole("link", { name: "Export Key" }).click();
  await press("Show Key");
  const saved = await page.locator("p.font-mono").innerText();
  await page.getByRole("link", { name: "Back" }).click();
  await press("Sign Out");
  await press("Delete Key");
  await page.getByRole("link", { name: "I Have a Key" }).click();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.getByLabel("Key", { exact: true }).fill(saved);
  await press("Import");
  await page.getByText("2.75").first().waitFor();
  await page.getByRole("link", { name: "Send", exact: true }).click();
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("1");
  await press("Review");
  await press("Send 1.00 USDC");
  await title("1.00 USDC sent");
  pass("a saved key brings the address back, and it can pay", "1.75 left");
} catch (error) {
  const shown = await browser.contexts()[0]?.pages()[0]?.locator("body").innerText();
  console.log(`The screen showed:\n${shown}`);
  throw error;
} finally {
  await browser.close();
  await web.close();
  await service.stop();
}
