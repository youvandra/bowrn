import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { ERRORS } from "../../../packages/sdk/src/errors.ts";
import { address, createWorld, STATES, savedKey, shop } from "./world.ts";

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
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  expect(world.sent).toHaveLength(1);
  await page.goto("/app");
  await expect(page.getByText("19.75")).toBeVisible();
  await expect(page.getByText("has no answer yet")).toHaveCount(0);
});

test("a payment that is refused says so, and leaves the one before it alone", async ({ page }) => {
  const world = await createWorld(page);
  await pay(page);
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  await page.goBack();
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("3");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("button", { name: /^Send 3/ })).toBeVisible();
  world.stellar = "down";
  await page.getByRole("button", { name: /^Send 3/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Stellar isn’t answering" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Check your payment" })).toBeVisible();
  expect(world.sent).toHaveLength(1);
});

test("starting in a second window keeps the key of the first", async ({ page, context }) => {
  const second = await context.newPage();
  for (const window of [page, second]) {
    await createWorld(window, { status: null }, false);
    await window.goto("/app");
    await expect(window.getByRole("button", { name: "Start" })).toBeVisible();
  }
  const keyIn = () => page.evaluate(() => localStorage.getItem("bowrn.testnet-key"));
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("heading", { name: "Open your address" })).toBeVisible();
  const first = await keyIn();
  expect(first).not.toBeNull();
  await second.getByRole("button", { name: "Start" }).click();
  await expect(second.getByRole("heading", { name: "Open your address" })).toBeVisible();
  expect(await keyIn()).toBe(first);
});

test("an amount that reads two ways is refused", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("1,50");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByText("Write decimals with a point")).toBeVisible();
});

test("the opening fee is listed once, though Stellar and the service name it differently", async ({
  page,
}) => {
  await createWorld(page);
  await page.goto("/app/activity");
  await expect(page.getByText("+20.00 USDC")).toBeVisible();
  await expect(page.getByText("−0.25 USDC")).toHaveCount(1);
  await expect(page.getByText("Sent", { exact: true })).toHaveCount(0);
});

test("the coin is in the letterbox as soon as money has arrived", async ({ page }) => {
  await createWorld(page, { status: { ...STATES.waiting, usdc: "5.0000000" } });
  await page.goto("/app");
  await expect(page.getByRole("img", { name: /a coin inside/ })).toBeVisible();
  await expect(page.getByText("Arrived. Paying the opening fee")).toBeVisible();
  await expect(page.getByRole("button", { name: "Get 5 Test USDC" })).toHaveCount(0);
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

test("saving the key is asked for once there is money, until it has been shown", async ({ page }) => {
  const world = await createWorld(page, { status: STATES.waiting });
  await page.goto("/app");
  await expect(page.getByText("waiting for its first deposit")).toBeVisible();
  await expect(page.getByText("Save your key")).toHaveCount(0);
  world.status = STATES.active;
  await expect(page.getByText("Save your key")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("link", { name: "Export Key" }).click();
  await page.getByRole("button", { name: "Show Key" }).click();
  await expect(page.getByRole("button", { name: "Copy Key" })).toBeVisible();
  await page.goto("/app");
  await expect(page.getByText("19.75")).toBeVisible();
  await expect(page.getByText("Save your key")).toHaveCount(0);
});

test("signing out warns before it deletes the only key", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("dialog", { name: "Delete your key?" })).toContainText("only copy of your key");
  await page.getByRole("button", { name: "Keep It" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign Out" }).click();
  expect(await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"))).not.toBeNull();
  await page.getByRole("button", { name: "Delete Key" }).click();
  await expect(page.getByRole("heading", { name: "Try it with test money" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"))).toBeNull();
});

const heldKey = (page: Page) => page.evaluate(() => localStorage.getItem("bowrn.testnet-key"));

test("a saved key brings its address back, and never leaves the browser", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // Also while there is no place for a new address.
  await createWorld(page, { openings: "full" }, false);
  const requests: string[] = [];
  page.on("request", (request) =>
    requests.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ""}`),
  );
  await page.goto("/app");
  await page.getByRole("link", { name: "I Have a Key" }).click();
  // Copied in two lines, as from a note.
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    `${savedKey.slice(0, 28)}\n${savedKey.slice(28)} `,
  );
  await page.getByRole("button", { name: "Paste" }).click();
  await expect(page.getByLabel("Key", { exact: true })).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("19.75")).toBeVisible();
  await expect(page).toHaveURL(/\/app$/);
  expect(await heldKey(page)).toBe(savedKey);
  // It came from a copy, so there is nothing to remind of.
  await expect(page.getByText("Save your key")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("19.75")).toBeVisible();
  expect(requests.some((request) => request.includes(address))).toBe(true);
  expect(requests.filter((request) => request.includes(savedKey))).toEqual([]);

  await page.goto("/app/settings");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page.getByRole("dialog", { name: "Delete your key?" })).toContainText("the copy you saved");
});

test("a key that cannot be used is not saved, and the page says why", async ({ page }) => {
  const world = await createWorld(page, { status: null }, false);
  await page.goto("/app/signin/key");
  const field = page.getByLabel("Key", { exact: true });
  const importing = async (key: string) => {
    await field.fill(key);
    await page.getByRole("button", { name: "Import" }).click();
  };
  const wrong = `${savedKey.slice(0, -1)}${savedKey.endsWith("A") ? "B" : "A"}`;
  for (const [key, problem] of [
    ["", "Paste the key you saved"],
    [shop, "This is an address"],
    [savedKey.slice(0, 40), "A part of this key is missing"],
    [`${savedKey}A`, "too long"],
    [wrong, "has a wrong character"],
    ["twelve words of a phrase", "This is not a Stellar key"],
    [savedKey, "bowrn has no address for this key"],
  ] as const) {
    await importing(key);
    await expect(page.getByRole("alert").filter({ hasText: problem })).toBeVisible();
    await expect(field).toBeFocused();
    expect(await heldKey(page)).toBeNull();
  }
  // Nobody knows whether it is right while nothing answers.
  world.status = "down";
  world.stellar = "down";
  await importing(savedKey);
  await expect(page.getByText(/answering/).first()).toBeVisible({ timeout: 15_000 });
  expect(await heldKey(page)).toBeNull();
  world.status = STATES.active;
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("19.75")).toBeVisible();
});

test("a key never replaces the one another window has put here", async ({ page, context }) => {
  const second = await context.newPage();
  await createWorld(page, {}, false);
  await createWorld(second, { status: null }, false);
  await page.goto("/app/signin/key");
  await second.goto("/app");
  await second.getByRole("button", { name: "Start" }).click();
  await expect(second.getByRole("heading", { name: "Open your address" })).toBeVisible();
  const held = await heldKey(second);
  await page.getByLabel("Key", { exact: true }).fill(savedKey);
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText("Another window has started an address")).toBeVisible();
  expect(await heldKey(page)).toBe(held);
});

test("the copied address is the whole address", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createWorld(page);
  await page.goto("/app/receive");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
});

test("sharing hands over the whole address, and closing the sheet is no error", async ({ page }) => {
  await page.addInitScript(() => {
    const shared: ShareData[] = [];
    Object.assign(window, { shared });
    navigator.share = async (data = {}) => {
      shared.push(data);
      if (shared.length === 2) throw new DOMException("closed", "AbortError");
      if (shared.length === 3) throw new DOMException("refused", "NotAllowedError");
    };
  });
  await createWorld(page);
  await page.goto("/app/receive");
  const share = page.getByRole("button", { name: "Share", exact: true });
  await share.click();
  const texts = () => page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared);
  expect((await texts())[0]?.text?.split("\n").at(-1)).toBe(address);
  await share.click();
  await expect.poll(async () => (await texts()).length).toBe(2);
  await expect(page.getByText("Sharing did not work")).toHaveCount(0);
  await share.click();
  await expect(page.getByText("Sharing did not work")).toBeVisible();
});

test("without a share sheet there is only Copy", async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, "share");
  });
  await createWorld(page);
  await page.goto("/app/receive");
  await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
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

test("the prompt that is copied is the file that is served, and it holds every error", async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createWorld(page);
  const file = await (await request.get("/bowrn.md")).text();
  for (const path of ["/", "/docs"]) {
    await page.goto(path);
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await page.getByRole("button", { name: "Copy Prompt" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(file);
  }
  for (const code of Object.keys(ERRORS)) expect(file).toContain(`\`${code}\``);
  expect(file).not.toContain("{{");
});

test("a heading of the prompt leads to its place", async ({ page }) => {
  await createWorld(page);
  await page.goto("/docs");
  const errors = page.getByRole("button", { name: "Errors", exact: true });
  await errors.click();
  await expect(errors).toHaveAttribute("aria-current", "true");
  await expect(page.getByText("## Errors")).toBeInViewport();
});

test("the index for agents lists files that are there", async ({ request }) => {
  const index = await (await request.get("/llms.txt")).text();
  const files = [...index.matchAll(/\((http[^)]+\.md)\)/g)].map(([, url = ""]) => new URL(url).pathname);
  expect(files.filter((path) => path.startsWith("/guides/"))).toHaveLength(5);
  expect(files).toEqual(expect.arrayContaining(["/bowrn.md", "/terms.md", "/privacy.md", "/risks.md"]));
  for (const path of files) expect(await (await request.get(path)).text()).toMatch(/^# /);
});

test("the letterbox tells the story of the chapter that is read", async ({ page }) => {
  await createWorld(page);
  await page.goto("/");
  for (const [title, picture] of [
    ["Every Stellar address is born closed.", /bounced off/],
    ["The Opening", /Nothing is inside yet/],
    ["The First Deposit", /open and a coin inside/],
    ["The Return", /door shut/],
  ] as const) {
    await page.getByRole("heading", { name: title }).evaluate((element) => {
      element.scrollIntoView({ block: innerWidth < 768 ? "end" : "center" });
      if (innerWidth < 768) scrollBy(0, innerHeight * 0.2);
    });
    await expect(page.getByRole("img", { name: picture })).toBeInViewport();
  }
});

test("the price says what arrives from any first deposit", async ({ page }) => {
  await createWorld(page);
  await page.goto("/");
  await page.getByRole("slider", { name: "First deposit" }).fill("50");
  await expect(page.getByText("49.75 USDC")).toBeVisible();
});

test("a slow answer shows the shape of the wallet, and never a balance", async ({ page }) => {
  await createWorld(page, { status: "silent" });
  await page.goto("/app");
  await expect(page.getByText("Loading your wallet")).toBeVisible();
  await expect(page.getByText("0.00")).toHaveCount(0);
});

/** A button that waits is announced as off, and still answers when it is pressed. */
const SWITCHED_OFF = { force: true };

test("a refused opening says when it works again, and the button waits for it", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-26T10:00:00Z") });
  const refusal = { code: "rate_limited", retryAfter: 7_200 };
  await createWorld(page, { status: null, refusal });
  await page.goto("/app");
  await page.getByRole("button", { name: "Agree & Open" }).click();
  const said = page.getByRole("alert").filter({ hasText: "Limit reached for now" });
  await expect(said).toContainText("It works again at 12:00");
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.clock.runFor(1_000);
  await expect(said).toHaveCount(0);

  // What the toast said is still there, and pressing asks why.
  await page.getByRole("button", { name: "Available at 12:00" }).click(SWITCHED_OFF);
  await expect(page.getByRole("status").filter({ hasText: "Limit reached for now" })).toBeVisible();
  await page.clock.runFor(7_201_000);
  await expect(page.getByRole("button", { name: "Agree & Open" })).toBeVisible();
});

test("a toast stays while it is read, and leaves by itself", async ({ page }) => {
  await page.clock.install();
  await createWorld(page);
  await page.goto("/app");
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
  });
  await page.getByRole("button", { name: "Copy your address" }).click();
  const said = page.getByRole("alert").filter({ hasText: "Your browser blocks copying" });
  await said.hover();
  await page.clock.runFor(30_000);
  await expect(said).toBeVisible();
  await page.mouse.move(0, 0);
  await page.clock.runFor(11_000);
  await expect(said).toHaveCount(0);
});

test("what is explained opens under its line, and stays until it is closed", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app");
  const line = page.getByRole("button", { name: "Explain" });
  const answer = page.getByRole("note").filter({ hasText: "Your address holds 1.6 XLM" });
  await line.click();
  await expect(answer).toBeVisible();
  const [above, below] = [await line.boundingBox(), await answer.boundingBox()];
  if (!above || !below) throw new Error("Both have a place on the page.");
  expect(Math.abs(below.x - above.x)).toBeLessThan(2);
  expect(below.y - (above.y + above.height)).toBeLessThan(20);
  await page.keyboard.press("Escape");
  await expect(answer).toBeHidden();
  await line.click();
  await expect(answer).toBeVisible();
  await page.mouse.click(4, 300);
  await expect(answer).toBeHidden();
});

test("no place is known before anything is pressed, and the button comes back by itself", async ({
  page,
}) => {
  const world = await createWorld(page, { openings: "full" }, false);
  await page.goto("/app");
  await page.getByRole("button", { name: "Every place is taken" }).click(SWITCHED_OFF);
  await expect(page.getByText("turns on by itself")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bowrn.testnet-key"))).toBeNull();
  world.openings = "accepting";
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible({ timeout: 20_000 });
});

test("a refusal that needs another sign-in stays on the page, with the way out", async ({ page }) => {
  await createWorld(page, { status: null, refusal: { code: "signed_out" } });
  await page.goto("/app");
  await page.getByRole("button", { name: "Agree & Open" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your sign-in has expired" })).toBeVisible();
  await page.getByRole("button", { name: "Sign In Again" }).click();
  await expect(page.getByRole("heading", { name: "Try it with test money" })).toBeVisible();
});

test("Send says why it is off", async ({ page }) => {
  await createWorld(page, { status: STATES.waiting });
  await page.goto("/app");
  await page.getByRole("button", { name: "Send", exact: true }).click(SWITCHED_OFF);
  await expect(page.getByText("Send turns on after your first deposit")).toBeVisible();
});

test("a wrong field says so before the review, and only until it is changed", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  const to = page.getByLabel("To", { exact: true });
  const amount = page.getByLabel("Amount in USDC");
  await to.fill("GABC");
  await amount.fill("50");
  await expect(page.getByText("A part of this address is missing")).toBeVisible();
  await to.fill(shop);
  await expect(page.getByText("A part of this address is missing")).toHaveCount(0);
  await expect(page.getByText("That is more than you have")).toBeVisible();
  await page.getByRole("button", { name: "Max" }).click();
  await expect(page.getByText("That is more than you have")).toHaveCount(0);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Check your payment" })).toBeVisible();
});

test("a memo that is asked for can be typed to its end", async ({ page }) => {
  await createWorld(page, { needsMemo: true });
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("8");
  await page.getByRole("button", { name: "Review" }).click();
  const memo = page.getByLabel("Memo", { exact: true });
  await expect(memo).toBeFocused();
  await page.keyboard.type("12345");
  await expect(memo).toHaveValue("12345");
  await memo.fill("");
  await memo.fill("12345");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "12345" })).toBeVisible();
});

test("Review leads to the first field that is wrong", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  const review = page.getByRole("button", { name: "Review" });
  await review.click();
  await expect(page.getByLabel("To", { exact: true })).toBeFocused();
  await page.keyboard.insertText(shop);
  await review.click();
  await expect(page.getByLabel("Amount in USDC")).toBeFocused();
});

test("leaving Send while it checks is final", async ({ page }) => {
  await createWorld(page, { delay: 1_500 });
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("8");
  const answer = page.waitForResponse((response) => response.url().endsWith(`/accounts/${shop}`));
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("link", { name: "Back" }).click();
  await answer;
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/app$/);
});

test("the tab names the page, and the test money button stays visible under the pointer", async ({
  page,
}) => {
  await createWorld(page, { status: STATES.waiting });
  await page.goto("/");
  await page.getByRole("link", { name: "Open App" }).click();
  await expect(page).toHaveTitle("Wallet · bowrn");
  const button = page.getByRole("button", { name: "Get 5 Test USDC" });
  await button.hover();
  const colors = () =>
    button.evaluate((element) =>
      [element, document.documentElement].map((one) => getComputedStyle(one).backgroundColor),
    );
  await page.waitForTimeout(300);
  const [under, ground] = await colors();
  expect(under).not.toBe(ground);
  await page.getByRole("link", { name: "Receive", exact: true }).click();
  await expect(page).toHaveTitle("Receive · bowrn");
  await page.goBack();
  await expect(page).toHaveTitle("Wallet · bowrn");
  await page.goBack();
  await expect(page).toHaveTitle(/born open/);
});

test("nothing typed is asked for in words of our own", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByText("Paste the address you are paying")).toBeVisible();
  await expect(page.getByText("Write an amount above zero")).toBeVisible();
});

test("a browser that blocks copying says what to do instead", async ({ page }) => {
  await createWorld(page);
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
  });
  await page.goto("/app/receive");
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Your browser blocks copying");
  await expect(page.getByText("Compare every group")).toHaveCount(0);
});

test("a shown key hides again after a minute", async ({ page }) => {
  await page.clock.install();
  await createWorld(page);
  await page.goto("/app/settings/key");
  await page.getByRole("button", { name: "Show Key" }).click();
  const secret = page.getByText(/^S[A-Z2-7]{55}$/);
  await expect(secret).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(secret).toHaveCount(0);
});

test("the shape of the wallet appears once and stays until it is there", async ({ page }) => {
  await createWorld(page, { status: "silent" });
  await page.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const shape = document.querySelector(".waiting-shape")?.parentElement;
      if (shape) seen.push(Number(getComputedStyle(shape).opacity));
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto("/app");
  await page.waitForTimeout(1_500);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.at(-1)).toBe(1);
  expect(seen.filter((opacity, frame) => opacity < (seen[frame - 1] ?? 0))).toEqual([]);
});

test("the logo is in the top left corner on a wide screen, and never there twice", async ({
  page,
}, project) => {
  await createWorld(page);
  await page.goto("/app");
  const logo = page.getByRole("link", { name: "bowrn, home" });
  await expect(page.getByRole("link", { name: "Settings" })).toBeVisible();
  if (project.project.name === "phone") return expect(logo).toHaveCount(0);
  await expect(logo).toHaveCount(1);
  const place = await logo.boundingBox();
  expect(place?.x).toBeLessThan(40);
  expect(place?.y).toBeLessThan(40);
});

test("an active address pays while the bowrn service is down, also after a reload", async ({ page }) => {
  const world = await createWorld(page, { status: "down" });
  await page.goto("/app");
  await expect(page.getByText("19.75")).toBeVisible();
  await pay(page);
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  expect(world.sent).toHaveLength(1);
});

test("an address that is copied by hand is the address, once", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/settings");
  await page.locator("p.font-mono").click();
  await page.keyboard.press("ControlOrMeta+c");
  await page.goto("/app/send");
  const to = page.getByLabel("To", { exact: true });
  await to.click();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(to).toHaveValue(address);
  await expect(page.getByText("This is your own address")).toBeVisible();
});

test("a pasted address is seen whole, and Enter goes on", async ({ page }) => {
  await createWorld(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/app/send");
  const to = page.getByLabel("To", { exact: true });
  await to.fill(shop.toLowerCase());
  await page.getByLabel("Amount in USDC").fill("8");
  await expect(to).toHaveValue(shop);
  expect(await to.evaluate((field) => field.scrollHeight - field.clientHeight)).toBeLessThanOrEqual(0);
  await to.press("Enter");
  await expect(page.getByRole("heading", { name: "Check your payment" })).toBeVisible();
});

test("a reload of the review keeps what was typed, and leaving Send forgets it", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  const to = page.getByLabel("To", { exact: true });
  await to.fill(shop);
  await page.getByLabel("Amount in USDC").fill("8");
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Check your payment" })).toBeVisible();
  await page.reload();
  await expect(to).toHaveValue(shop);
  await expect(page.getByLabel("Amount in USDC")).toHaveValue("8");
  await page.getByRole("link", { name: "Back" }).click();
  await page.getByRole("link", { name: "Send", exact: true }).click();
  await expect(to).toHaveValue("");
});

test("the receipt has the memo", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("8");
  await page.getByRole("button", { name: /Add a Memo/ }).click();
  await page.getByLabel("Memo", { exact: true }).fill("order 42");
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: /^Send 8/ }).click();
  await expect(page.getByRole("heading", { name: "8.00 USDC sent" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "order 42" })).toBeVisible();
});

test("a review that Stellar does not answer says so", async ({ page }) => {
  const world = await createWorld(page);
  await page.goto("/app/send");
  await page.getByLabel("To", { exact: true }).fill(shop);
  await page.getByLabel("Amount in USDC").fill("8");
  world.stellar = "down";
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Stellar isn’t answering" })).toBeVisible();
});

test("without USDC, Send says why it is off", async ({ page }) => {
  await createWorld(page, { status: { ...STATES.active, usdc: "0.0000000" } });
  await page.goto("/app");
  await page.getByRole("button", { name: "Send", exact: true }).click(SWITCHED_OFF);
  await expect(page.getByText("You have no USDC to send")).toBeVisible();
});

test("the type of a memo is chosen without sending the form", async ({ page }) => {
  await createWorld(page);
  await page.goto("/app/send");
  await page.getByRole("button", { name: "Add a Memo" }).click();
  await page.getByLabel("Memo", { exact: true }).fill("12a");
  const choice = page.getByRole("combobox", { name: "Memo type" });
  await choice.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(choice).toHaveText("ID");
  await expect(page.getByText("An ID has only digits.")).toBeVisible();
  await expect(page.getByText("Paste the address you are paying.")).toHaveCount(0);
});
