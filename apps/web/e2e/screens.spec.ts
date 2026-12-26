import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { createWorld, STATES, shop, type World } from "./world.ts";

interface Screen {
  path: string;
  world?: Partial<World>;
  isSignedOut?: boolean;
  /** Text that proves the right screen is showing. */
  shows: string;
  act?: (page: Page) => Promise<void>;
}

const fillPayment = async (page: Page, to: string) => {
  await page.getByLabel("To", { exact: true }).fill(to);
  await page.getByLabel("Amount in USDC").fill("8");
  await page.getByRole("button", { name: "Review" }).click();
};
const pay = async (page: Page) => {
  await fillPayment(page, shop);
  await page.getByRole("button", { name: "Send 8.00 USDC" }).click();
};

const SCREENS: Record<string, Screen> = {
  landing: { path: "/", shows: "born open" },
  quickstart: { path: "/docs", shows: "npm install http://localhost:5173/bowrn-sdk" },
  concepts: { path: "/docs/concepts", shows: "The ledger enforces" },
  keys: { path: "/docs/keys", shows: "Your own signer" },
  payments: { path: "/docs/payments", shows: "never pay twice" },
  errors: { path: "/docs/errors", shows: "terms_over_limit" },
  api: { path: "/docs/api", shows: "/v1/offers" },
  testnet: { path: "/docs/testnet", shows: "Resets" },
  security: { path: "/docs/security", shows: "Enforced by the ledger" },
  "no-guide": { path: "/docs/nothing", shows: "Nothing lives" },
  developers: { path: "/developers", shows: "Open an Address" },
  "developers-refused": {
    path: "/developers",
    world: { status: null },
    shows: "as many addresses as it can",
    act: (page) => page.getByRole("button", { name: "Open an Address" }).click(),
  },
  terms: { path: "/terms", shows: "The opening fee" },
  privacy: { path: "/privacy", shows: "What the service keeps" },
  risks: { path: "/risks", shows: "Payments are final" },
  status: { path: "/status", shows: "Working" },
  help: { path: "/help", shows: "My deposit has not arrived" },
  "not-found": { path: "/nothing", shows: "Nothing lives" },
  signin: { path: "/app", isSignedOut: true, shows: "Try it with test money" },
  "signin-full": { path: "/app", isSignedOut: true, world: { openings: "full" }, shows: "Every place" },
  agree: { path: "/app", world: { status: null }, shows: "Closes if unused" },
  "agree-refused": {
    path: "/app",
    world: { status: null },
    shows: "as many addresses as it can",
    act: (page) => page.getByRole("button", { name: "Agree and Open" }).click(),
  },
  waiting: { path: "/app", world: { status: STATES.waiting }, shows: "Send Test USDC" },
  partial: { path: "/app", world: { status: STATES.partial }, shows: "0.15 more pays" },
  home: { path: "/app", shows: "+20.00 USDC" },
  paused: { path: "/app", world: { status: STATES.frozen }, shows: "Restore Address" },
  restore: { path: "/app/agree", world: { status: STATES.frozen }, shows: "Agree and Restore" },
  closed: { path: "/app", world: { status: STATES.closed }, shows: "Closed on 26 January" },
  down: { path: "/app", world: { status: "down" }, shows: "can’t load right now" },
  receive: { path: "/app/receive", shows: "Copy Address" },
  exchange: { path: "/app/receive/exchange", shows: "Choose the Stellar network" },
  send: { path: "/app/send", shows: "19.75 available" },
  "send-errors": {
    path: "/app/send",
    shows: "This is not a Stellar address",
    act: (page) => fillPayment(page, "GABC"),
  },
  review: { path: "/app/send", shows: "11.75 USDC", act: (page) => fillPayment(page, shop) },
  sent: { path: "/app/send", shows: "8.00 USDC sent", act: pay },
  activity: { path: "/app/activity", shows: "Received" },
  settings: { path: "/app/settings", shows: "Stellar testnet" },
  "app-help": { path: "/app/settings/help", shows: "My deposit has not arrived" },
  key: { path: "/app/settings/key", shows: "Show My Key" },
};

for (const [name, { path, world, isSignedOut = false, shows, act }] of Object.entries(SCREENS)) {
  test(`${name} fits its window and can be used by everyone`, async ({ page }, { project }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await createWorld(page, world, !isSignedOut);
    await page.goto(path);
    await act?.(page);
    await expect(page.getByText(shows).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("h1").first()).toBeVisible();
    for (const picture of await page.locator("img:visible").all()) await picture.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready.then(() => scrollTo(0, 0)));

    const folder = process.env.SHOTS;
    if (folder) await page.screenshot({ path: `${folder}/${name}-${project.name}.png`, fullPage: true });

    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(", ")}`),
    ).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      0,
    );
    expect(errors).toEqual([]);
  });
}
