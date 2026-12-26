import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { address, createWorld, STATES, shop } from "./world.ts";

async function pay(page: Page, amount = "8") {
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill(amount);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: /^Send / }).click();
}

test("a payment is sent once, and back never returns to its review", async ({ page }) => {
  const world = await createWorld(page);
  await pay(page);
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  expect(world.sent).toHaveLength(1);
  await page.goBack();
  await expect(page.getByRole("button", { name: /^Send 8/ })).toHaveCount(0);
  expect(world.sent).toHaveLength(1);
});

test("a payment without an answer survives a reload and is the only one that can be sent", async ({
  page,
}) => {
  const world = await createWorld(page, { payment: "lost" });
  await pay(page);
  await expect(page.getByRole("heading", { name: "Sending 8.00 USDC" })).toBeVisible();
  await page.goto("/app");
  await expect(page.getByText("has no answer yet")).toBeVisible();
  await page.goto("/app/send");
  await expect(page.getByRole("heading", { name: "Your payment has no answer yet" })).toBeVisible();

  world.payment = "applied";
  await page.getByRole("button", { name: "Check Again" }).click();
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  expect(world.sent).toHaveLength(1);
  await page.goto("/app");
  await expect(page.getByText("19.75")).toBeVisible();
  await expect(page.getByText("has no answer yet")).toHaveCount(0);
});

test("an amount that reads two ways is refused", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("1,50");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByText("Write an amount above zero")).toBeVisible();
});

test("the first deposit shows up without a reload", async ({ page }) => {
  const world = await createWorld(page, { status: STATES.waiting });
  await page.goto("/app");
  await expect(page.getByText("waiting for its first deposit")).toBeVisible();
  world.status = STATES.active;
  await expect(page.getByText("19.75")).toBeVisible({ timeout: 10_000 });
});

test("a balance that cannot be refreshed says how old it is", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app");
  await expect(page.getByText("19.75")).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText(/You’re offline\. Balance from \d\d:\d\d/)).toBeVisible();
  await expect(page.getByText("19.75")).toBeVisible();
});

test("an address that is not open is never shown for receiving", async ({ page }) => {
  await createWorld(page, { status: STATES.closed });
  await page.goto("/app/receive");
  await expect(page.getByText("Closed on 26 January")).toBeVisible();
});

test("signing out warns before it deletes the only key", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("alert")).toContainText("only copy of your key");
  expect(await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"))).not.toBeNull();
  await page.getByRole("button", { name: "Delete Key and Sign Out" }).click();
  await expect(page.getByRole("heading", { name: "Try it with test money" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"))).toBeNull();
});

test("the copied address is the whole address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createWorld(page);
  await page.goto("/app/receive");
  await page.getByRole("button", { name: "Copy Address" }).click();
  await expect(page.getByRole("button", { name: "Address Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
});

test("the reminder is three days before the address is paused", async ({ page }) => {
  await createWorld(page, { status: STATES.waiting });
  await page.goto("/app");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Add to Calendar" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("bowrn.ics");
  expect(await readFile(await file.path(), "utf8")).toContain("DTSTART:20270122T094000Z");
});

test("the status page says when the service does not answer", async ({ page }) => {
  await createWorld(page);
  await page.route("**/api/readyz", (route) => route.abort());
  await page.goto("/status");
  await expect(page.getByText("Not answering")).toBeVisible();
});

test("a link inside a guide opens the next one at its top, without a new page load", async ({ page }) => {
  await createWorld(page);
  await page.goto("/docs/quickstart");
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  await page.getByRole("link", { name: "Payments and Retries" }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Payments and Retries" })).toBeVisible();
  expect(await page.evaluate(() => [scrollY, "stayed" in window])).toEqual([0, true]);
});

test("every guide is also there as Markdown, and the index lists it", async ({ request }) => {
  const index = await (await request.get("/llms.txt")).text();
  const guides = [...index.matchAll(/\((http[^)]+\.md)\)/g)].map(([, url = ""]) => new URL(url).pathname);
  expect(guides).toHaveLength(11);
  for (const path of guides) expect(await (await request.get(path)).text()).toMatch(/^# /);
});
