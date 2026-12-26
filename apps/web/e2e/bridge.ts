// USDC from Base Sepolia, brought by clicking through the wallet. The service, both chains and Circle are real, and only
// the Ethereum wallet is a stand-in: it signs with the test key of `npm run test:testnet:cctp`, which needs test money.
// Run it with `npm run test:testnet:bridge`. SITE=https://… uses a website that is already running.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { TESTNET } from "@bowrn/sdk";
import { chromium } from "@playwright/test";
import { Horizon, Keypair } from "@stellar/stellar-sdk";
import { createPublicClient, createWalletClient, type Hex, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { createServer } from "vite";
import { pass, settingsFor, startService } from "./service.ts";

const WEB_PORT = 5199;
const running = process.env.SITE;
const keyFile = join(import.meta.dirname, "../../../data/cctp/base-sepolia.key");
const account = privateKeyToAccount((await readFile(keyFile, "utf8")).trim() as Hex);
const chain = { chain: baseSepolia, transport: http("https://sepolia.base.org") };
const [reader, signer] = [createPublicClient(chain), createWalletClient({ ...chain, account })];

/** Says yes to everything, as a person would in MetaMask, and passes the rest on to Base. */
async function request({ method, params = [] }: { method: string; params?: unknown[] }) {
  if (method === "eth_requestAccounts" || method === "eth_accounts") return [account.address];
  if (method === "wallet_switchEthereumChain") return null;
  if (method === "eth_sendTransaction") {
    const { to, data } = params[0] as { to: Hex; data: Hex };
    return signer.sendTransaction({ to, data });
  }
  return reader.request({ method, params } as Parameters<typeof reader.request>[0]);
}

const service = running ? undefined : await startService(4199, `http://localhost:${WEB_PORT}`);
if (service) Object.assign(process.env, settingsFor(service));
const web = service
  ? await createServer({
      root: join(import.meta.dirname, ".."),
      server: { port: WEB_PORT, strictPort: true },
      logLevel: "error",
    })
  : undefined;
const browser = await chromium.launch({ channel: "chrome" });

try {
  await web?.listen();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (error) => console.log(`page error: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && console.log(`console: ${message.text()}`));
  await page.exposeFunction("askBase", request);
  await page.addInitScript(() => {
    const { askBase } = globalThis as unknown as { askBase: (question: unknown) => Promise<unknown> };
    Object.assign(globalThis, { ethereum: { request: askBase, on() {}, removeListener() {} } });
  });
  const press = (name: string) => page.getByRole("button", { name }).click();

  await page.goto(`${running ?? `http://localhost:${WEB_PORT}`}/app`);
  await press("Start");
  await press("Agree & Open");
  await page.getByText("waiting for its first deposit").waitFor();
  const secret = await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"));
  const address = Keypair.fromSecret(secret ?? "").publicKey();
  const horizon = new Horizon.Server(TESTNET.horizon);
  const xlm = async () =>
    (await horizon.loadAccount(address)).balances.find(({ asset_type }) => asset_type === "native")?.balance;
  assert.equal(await xlm(), "0.0000000");
  pass("an address opens with no XLM on it", address);

  await page.getByRole("link", { name: "Receive" }).click();
  await page.getByRole("link", { name: "From Base" }).click();
  await press("Connect Browser Wallet");
  await page.getByLabel("Amount in USDC").fill("2");
  await press("Bring USDC");
  await page.getByText("You can close this page").waitFor();
  const burn = await page.getByRole("link", { name: /^0x/ }).getAttribute("href");
  pass("2 USDC left Base", burn ?? "");

  // As if the window was closed and opened again.
  await page.reload();
  await page.getByRole("heading", { name: /USDC arrived$/ }).waitFor({ timeout: 180_000 });
  const mint = await page.getByRole("link", { name: /^[0-9a-f]{8}…/ }).getAttribute("href");
  pass("it arrived on Stellar", mint ?? "");

  await page.getByRole("link", { name: "Done" }).click();
  await page.getByRole("link", { name: "Send", exact: true }).waitFor();
  assert.equal(await xlm(), "1.6000000");
  await page.getByText("Received").waitFor();
  pass("the address is active, and the deposit is listed", "1.6 XLM");
} catch (error) {
  const shown = await browser.contexts()[0]?.pages()[0]?.locator("body").innerText();
  console.log(`The screen showed:\n${shown}`);
  throw error;
} finally {
  await browser.close();
  await web?.close();
  await service?.stop();
}
