import { expect, test } from "@playwright/test";
import { address, createWorld, REQUESTS } from "./world.ts";

const NOTE = "Garden wall / 50%";
const { open, part, paid } = REQUESTS;
const linkOf = (request: string, note = "") => `/pay#${request}${note && `/${encodeURIComponent(note)}`}`;

test("what a request is for is in its link, and bowrn never hears of it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createWorld(page, { requests: [open] });
  const heard: string[] = [];
  page.on("request", (request) => heard.push(`${request.url()} ${request.postData() ?? ""}`));
  await page.addInitScript(
    ([request, note]) => localStorage.setItem("bowrn.request-notes", JSON.stringify({ [request]: note })),
    [open.address, NOTE] as const,
  );
  await page.goto(`/app/requests/${open.address}`);
  await expect(page.getByText(NOTE)).toBeVisible();
  await page.getByRole("button", { name: "Copy Link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).pathname + new URL(link).hash).toBe(linkOf(open.address, NOTE));
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Pay 25.00 USDC" })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeVisible();
  const told = heard.filter((text) => text.includes("Garden") && !text.startsWith(link));
  expect(told).toEqual([]);
});

test("the payment page follows the payment without a reload, and then cannot be paid", async ({ page }) => {
  const world = await createWorld(page, { requests: [open] }, false);
  await page.goto(linkOf(open.address));
  await expect(page.getByRole("heading", { name: "Pay 25.00 USDC" })).toBeVisible();
  world.requests = [{ ...part, address: open.address }];
  await expect(page.getByRole("heading", { name: "Pay 1.00 USDC" })).toBeVisible();
  await expect(page.getByText("24.00 of 25.00 arrived")).toBeVisible();
  world.requests = [{ ...paid, address: open.address }];
  await expect(page.getByRole("heading", { name: "25.00 USDC paid" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Copy|Pay/ })).toHaveCount(0);
});

test("the address that is copied for the payer is the one of the request", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createWorld(page, { requests: [open] }, false);
  await page.goto(linkOf(open.address));
  await page.getByRole("button", { name: "Copy Address" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(open.address);
  expect(copied).not.toBe(address);
});

test("a payment page keeps the last state while the service is away", async ({ page }) => {
  await createWorld(page, { requests: [open] }, false);
  await page.goto(linkOf(open.address));
  await expect(page.getByRole("heading", { name: "Pay 25.00 USDC" })).toBeVisible();
  await page.route("**/api/v1/invoices/**", (route) => route.abort());
  await page.waitForTimeout(4_000);
  await expect(page.getByRole("heading", { name: "Pay 25.00 USDC" })).toBeVisible();
});

test("Home counts what is open, and signing out forgets what it was for", async ({ page }) => {
  await createWorld(page, { requests: [open, part, paid] });
  await page.goto("/app");
  await expect(page.getByRole("link", { name: /^Request/ })).toContainText("2 open");
  await page.evaluate(() => localStorage.setItem("bowrn.request-notes", '{"a":"b"}'));
  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.getByRole("button", { name: "Delete Key" }).click();
  await expect(page.getByRole("heading", { name: "Try it with test money" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bowrn.request-notes"))).toBeNull();
});

test("cancelling is asked for twice, and a paid request has nothing to cancel", async ({ page }) => {
  const world = await createWorld(page, { requests: [open] });
  await page.goto(`/app/requests/${open.address}`);
  await page.getByRole("button", { name: "Cancel Request" }).click();
  await expect(page.getByRole("dialog", { name: "Cancel this request?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep It Open" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(world.sent).toHaveLength(0);
  world.requests = [{ ...paid, address: open.address }];
  await expect(page.getByText("Paid. It is in your address.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel Request" })).toHaveCount(0);
});
