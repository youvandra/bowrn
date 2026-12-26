import { expect, test } from "@playwright/test";

/** A few words of each page that a program without JavaScript has to find. */
const PAGES = {
  "/": "bowrn covers the 1.5 XLM reserve",
  "/docs": "npm install http://localhost:5173/bowrn-sdk",
  "/guides": "Do you need a memo",
  "/guides/receive-usdc-without-xlm": "You keep 4.75 USDC",
  "/guides/usdc-withdrawal-to-stellar-failed": "op_no_destination",
  "/guides/xlm-needed-for-usdc": "Is 1 XLM enough?",
  "/guides/usdc-stellar-memo": "You forgot the memo",
  "/guides/sponsor-usdc-users": "op_low_reserve",
  "/status": "Its USDC stays on Stellar",
  "/terms": "The opening fee",
  "/privacy": "What the service keeps",
  "/risks": "Payments are final",
};

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  for (const [path, text] of Object.entries(PAGES))
    test(`${path} can be read`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByText(text).first()).toBeVisible();
      await expect(page.locator("h1").first()).toBeVisible();
    });
});

test("every page has a title, a description and an address of its own", async ({ page }) => {
  const seen = { titles: new Set(), descriptions: new Set() };
  for (const path of Object.keys(PAGES)) {
    const html = await (await page.request.get(path)).text();
    const partOf = (pattern: RegExp) => pattern.exec(html)?.[1];
    seen.titles.add(partOf(/<title>(.+)<\/title>/));
    seen.descriptions.add(partOf(/<meta name="description" content="(.+)" \/>/));
    expect(partOf(/<link rel="canonical" href="(.+)" \/>/)).toBe(`http://localhost:5173${path}`);
    expect(html).not.toContain("noindex");
  }
  expect(seen.titles.size).toBe(Object.keys(PAGES).length);
  expect(seen.descriptions.size).toBe(Object.keys(PAGES).length);
});

test("an address without a page answers 404, and the wallet stays out of search engines", async ({
  request,
}) => {
  for (const path of ["/nothing", "/docs/nothing", "/assets/nothing.js", "/.well-known/security.txt"])
    expect((await request.get(path)).status(), path).toBe(404);
  for (const path of ["/app", "/app/send"]) {
    const answer = await request.get(path);
    expect(answer.status()).toBe(200);
    expect(await answer.text()).toContain('<meta name="robots" content="noindex" />');
  }
});

test("everything the head, the sitemap and llms.txt name is there", async ({ request }) => {
  const textOf = async (path: string) => (await request.get(path)).text();
  const [home, docs, map, index, manifest] = await Promise.all(
    ["/", "/docs", "/sitemap.xml", "/llms.txt", "/manifest.webmanifest"].map(textOf),
  );
  const named = [
    ...`${home}${docs}`.matchAll(
      /(?:rel="(?:icon|manifest|alternate|apple-touch-icon)"[^>]*href|og:image" content)="([^"]+)"/g,
    ),
    ...`${map}`.matchAll(/<loc>(.+?)<\/loc>/g),
    ...`${index}`.matchAll(/\]\((.+?)\)/g),
    ...`${manifest}`.matchAll(/"src": "(.+?)"/g),
  ].map(([, address = ""]) => new URL(address, "http://localhost:5173").pathname);
  expect(named.length).toBeGreaterThan(18);
  for (const path of new Set(named)) expect((await request.get(path)).status(), path).toBe(200);
  expect(await textOf("/robots.txt")).toContain("Allow: /\nDisallow: /app\n");
  expect(await textOf("/llms-full.txt")).toBe(await textOf("/bowrn.md"));
});

test("a page that came as HTML is taken over without being drawn again", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", ({ message }) => errors.push(message));
  for (const path of Object.keys(PAGES)) {
    // Marks the title as it came. If React threw the page away, the mark would be gone.
    await page.addInitScript(() =>
      addEventListener(
        "readystatechange",
        () => document.querySelector("h1")?.setAttribute("data-came", ""),
        {
          capture: true,
        },
      ),
    );
    await page.goto(path);
    await page.waitForFunction(() =>
      Object.keys(document.getElementById("root") ?? {}).some((key) => key.startsWith("__reactContainer")),
    );
    await page.waitForTimeout(150);
    await expect(page.locator("h1[data-came]"), path).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test("a guide answers in its first sentence, and says what works with real money today", async ({
  request,
}) => {
  const guides = Object.keys(PAGES).filter((path) => path.startsWith("/guides/"));
  for (const path of guides) {
    const html = await (await request.get(path)).text();
    const [, data = "{}"] = /<script type="application\/ld\+json">(.+?)<\/script>/.exec(html) ?? [];
    const facts = JSON.parse(data) as Record<string, string>;
    expect(facts["@type"]).toBe("Article");
    expect(facts.headline).toMatch(/\?$/);
    expect(html).toContain(facts.description);
    expect(html).toContain(`Checked on ${facts.dateModified}`);
    const text = await (await request.get(`${path}.md`)).text();
    expect(text).not.toContain("{{");
    // The memo page sends nobody to open an address.
    if (!path.endsWith("memo")) expect(text).toContain("Do not send real USDC to a testnet address");
  }
});
