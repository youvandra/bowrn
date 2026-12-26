// Does what the prompt says, word for word: an empty folder, the file's own commands and program, the real testnet.
// Then runs the live program of the docs page by clicking.
// Run it with `npm run test:quickstart` from the root. It takes about a minute.
import assert from "node:assert/strict";
import { exec } from "node:child_process";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { chromium } from "@playwright/test";
import { build, preview } from "vite";
import { pass, settingsFor, startService } from "./service.ts";

const SITE = "http://localhost:4199";
const service = await startService(4197, "*");
Object.assign(process.env, settingsFor({ ...service, url: `${SITE}/api` }), { VITE_SITE: SITE });
const root = join(import.meta.dirname, "..");
const outDir = "../../node_modules/.cache/bowrn-quickstart";
await build({ root, build: { outDir, emptyOutDir: true }, logLevel: "error" });
// The service answers under /api of the website, as it does on the server. The page may call nothing else.
const proxy = { "/api": { target: service.url, rewrite: (path: string) => path.replace(/^\/api/, "") } };
const site = await preview({ root, build: { outDir }, preview: { port: 4199, strictPort: true, proxy } });
const folder = await mkdtemp(join(tmpdir(), "bowrn-quickstart-"));
const browser = await chromium.launch({ channel: "chrome" });

/** Like a new terminal: nothing of this repository's npm settings reaches the commands. */
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("npm_")));
const run = async (command: string) =>
  (await promisify(exec)(command, { cwd: folder, env, timeout: 120_000 })).stdout;

try {
  const guide = await (await fetch(`${SITE}/bowrn.md`)).text();
  const code = (language: string) =>
    [...guide.matchAll(new RegExp(`\`\`\`${language}\\n(.*?)\`\`\``, "gs"))].map(([, text = ""]) => text);
  const [install = "", start = ""] = code("bash");
  await run(install);
  pass("the package installs from the website", install.trim());

  await writeFile(join(folder, "agent.mjs"), code("js")[0] ?? "");
  const first = await run(start);
  assert.match(first, /^open G[A-Z2-7]{55}$/m);
  assert.match(first, /^confirmed [0-9a-f]{64}$/m);
  pass("the program opens, receives and pays", first.trim().split("\n").at(-1) ?? "");
  const again = await run(start);
  assert.equal(again.split("\n")[0], first.split("\n")[0]);
  pass("a second run uses the same address", again.split("\n")[0] ?? "");
  assert.equal((await stat(join(folder, "agent.key"))).mode & 0o077, 0);
  pass("nobody else can read the key", (await readdir(folder)).join(", "));

  const page = await browser.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${SITE}/docs`);
  for (const [button, result] of [
    ["Open", "Opened with 0 XLM"],
    ["Deposit 5", "First deposit arrived"],
    ["Pay 1", "Payment confirmed"],
  ] as const) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.getByText(result).waitFor();
  }
  await page.getByText("3.75 USDC").waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/live.png` });
  pass("the live program runs in a browser", "3.75 USDC left");
} finally {
  await browser.close();
  await site.close();
  await service.stop();
  await rm(folder, { recursive: true });
}
