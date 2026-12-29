import { expect, type Page, test } from "@playwright/test";

const firstPaint = (page: Page) =>
  page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0, null, {
    timeout: 4000,
  });

for (const path of ["/", "/app"]) {
  test(`${path} shows while the font host does not answer`, async ({ page }) => {
    await page.route(/fontshare\.com/, () => undefined);
    await page.goto(path, { waitUntil: "commit" });
    await firstPaint(page);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  });
}

test("the font is used once it arrives", async ({ page }) => {
  await page.route(/api\.fontshare\.com/, (route) =>
    route.fulfill({
      contentType: "text/css",
      body: "@font-face{font-family:'General Sans';src:local('Arial')}",
    }),
  );
  await page.goto("/");
  await expect
    .poll(() => page.evaluate(() => [...document.fonts].some(({ family }) => /General Sans/.test(family))))
    .toBe(true);
});

test("the picture has its place before it arrives", async ({ page }) => {
  let deliver = () => {};
  const held = new Promise<void>((resolve) => {
    deliver = resolve;
  });
  await page.route(/hero.*\.webp/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const picture = page.getByRole("img", { name: /letterboxes/ });
  // Its size in the layout, which the opening animation does not change.
  const height = () => picture.evaluate((image: HTMLImageElement) => image.offsetHeight);
  await firstPaint(page);
  const before = await height();
  deliver();
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(before).toBe(await height());
});
