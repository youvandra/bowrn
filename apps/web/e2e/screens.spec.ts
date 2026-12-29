import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { addEthereum } from "./ethereum.ts";
import { createWorld, REQUESTS, STATES, savedKey, shop, type World } from "./world.ts";

interface Screen {
  path: string;
  world?: Partial<World>;
  isSignedOut?: boolean;
  /** Text that proves the right screen is showing. */
  shows: string;
  act?: (page: Page) => Promise<void>;
  /** With an Ethereum wallet in the browser. */
  ethereum?: Parameters<typeof addEthereum>[1];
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

const ask = async (page: Page, amount: string) => {
  await page.getByLabel("Amount in USDC").fill(amount);
  await page.getByRole("button", { name: "Create Request" }).click();
};
const requestOf = (state: keyof typeof REQUESTS) => ({
  path: `/app/requests/${REQUESTS[state].address}`,
  world: { requests: [REQUESTS[state]] },
});
const payOf = (state: keyof typeof REQUESTS) => ({
  path: `/pay#${REQUESTS[state].address}/Logo%20design%2C%20second%20half`,
  world: { requests: [REQUESTS[state]] },
  isSignedOut: true,
});
const importKey = async (page: Page, key: string) => {
  await page.getByLabel("Key", { exact: true }).fill(key);
  await page.getByRole("button", { name: "Import" }).click();
};
const agree = (page: Page) => page.getByRole("button", { name: "Agree & Open" }).click();
const connectBase = (page: Page) => page.getByRole("button", { name: "Connect" }).click();
const bring = async (page: Page) => {
  await connectBase(page);
  await page.getByLabel("Amount in USDC").fill("5");
  await page.getByRole("button", { name: "Bring USDC" }).click();
};
const ARRIVED = { state: "arrived", amount: "4.9993500", hash: "c".repeat(64) };
const LIMITED = { code: "rate_limited", retryAfter: 7_200 };
/** Another address that begins and ends like this one. */
const twinOf = (address: string) => `${address.slice(0, 8)}${"A".repeat(40)}${address.slice(-8)}`;

const SCREENS: Record<string, Screen> = {
  landing: { path: "/", shows: "born open" },
  docs: { path: "/docs", shows: "npm install http://localhost:5173/bowrn-sdk" },
  "docs-refused": {
    path: "/docs",
    world: { status: null, refusal: LIMITED },
    shows: "Limit reached for now",
    act: (page) => page.getByRole("button", { name: "Open", exact: true }).click(),
  },
  help: { path: "/docs#help", shows: "My deposit has not arrived" },
  guides: { path: "/guides", shows: "one question at a time" },
  guide: { path: "/guides/receive-usdc-without-xlm", shows: "Three ways to do it" },
  "guide-code": { path: "/guides/sponsor-usdc-users", shows: "beginSponsoringFutureReserves" },
  terms: { path: "/terms", shows: "The opening fee" },
  privacy: { path: "/privacy", shows: "What the service keeps" },
  risks: { path: "/risks", shows: "Payments are final" },
  status: { path: "/status", shows: "Working" },
  "not-found": { path: "/nothing", shows: "Nothing lives" },
  signin: { path: "/app", isSignedOut: true, shows: "Try it with test money" },
  "signin-full": { path: "/app", isSignedOut: true, world: { openings: "full" }, shows: "Every place" },
  import: { path: "/app/signin/key", isSignedOut: true, shows: "Never use a key that holds real money" },
  "import-wrong": {
    path: "/app/signin/key",
    isSignedOut: true,
    shows: "This is an address",
    act: (page) => importKey(page, shop),
  },
  "import-unknown": {
    path: "/app/signin/key",
    isSignedOut: true,
    world: { status: null },
    shows: "bowrn has no address for this key",
    act: (page) => importKey(page, savedKey),
  },
  "import-failed": {
    path: "/app/signin/key",
    isSignedOut: true,
    world: { status: "down", stellar: "down" },
    shows: "answering",
    act: (page) => importKey(page, savedKey),
  },
  agree: { path: "/app", world: { status: null }, shows: "If less arrives" },
  "agree-full": { path: "/app", world: { status: null, openings: "full" }, shows: "Every place is taken" },
  "agree-refused": {
    path: "/app",
    world: { status: null, refusal: LIMITED },
    shows: "Limit reached for now",
    act: agree,
  },
  "agree-signed-out": {
    path: "/app",
    world: { status: null, refusal: { code: "signed_out" } },
    shows: "Your sign-in has expired",
    act: agree,
  },
  "agree-in-line": {
    path: "/app",
    world: { status: null, refusal: { code: "busy" } },
    shows: "Others are opening too",
    act: agree,
  },
  waiting: { path: "/app", world: { status: STATES.waiting }, shows: "Get 5 Test USDC" },
  partial: { path: "/app", world: { status: STATES.partial }, shows: "0.10 of 0.25 USDC" },
  home: { path: "/app", shows: "+20.00 USDC" },
  "home-explained": {
    path: "/app",
    shows: "Locked as reserve",
    act: (page) => page.getByRole("button", { name: "Explain" }).click(),
  },
  paused: { path: "/app", world: { status: STATES.frozen }, shows: "Closes after" },
  restore: { path: "/app/agree", world: { status: STATES.frozen }, shows: "Agree & Restore" },
  closed: { path: "/app", world: { status: STATES.closed }, shows: "Closed on 26 January" },
  loading: { path: "/app", world: { status: "silent" }, shows: "Loading your wallet" },
  down: { path: "/app", world: { status: "down", stellar: "down" }, shows: "can’t load right now" },
  receive: { path: "/app/receive", shows: "From an Exchange" },
  exchange: { path: "/app/receive/exchange", shows: "Not with real USDC yet" },
  "base-no-wallet": { path: "/app/receive/base", shows: "No Ethereum wallet" },
  "base-connect": { path: "/app/receive/base", ethereum: {}, shows: "Under a minute" },
  "base-wallets": {
    path: "/app/receive/base",
    ethereum: { others: ["Phantom", "HashPack", "OKX Wallet", "QoreX"] },
    shows: "HashPack",
    act: (page) => page.getByRole("combobox", { name: "Wallet" }).click(),
  },
  "base-amount": {
    path: "/app/receive/base",
    world: { status: STATES.waiting },
    ethereum: {},
    shows: "20.00 available on Base",
    act: connectBase,
  },
  "base-progress": {
    path: "/app/receive/base",
    ethereum: {},
    shows: "You can close this page",
    act: bring,
  },
  "base-arrived": {
    path: "/app/receive/base",
    world: { arrival: ARRIVED },
    ethereum: {},
    shows: "4.99935 USDC arrived",
    act: bring,
  },
  "base-refused": {
    path: "/app/receive/base",
    world: { arrival: { state: "refused" } },
    ethereum: {},
    shows: "can’t finish this",
    act: bring,
  },
  send: { path: "/app/send", shows: "19.75 available" },
  "send-errors": {
    path: "/app/send",
    shows: "A part of this address is missing",
    act: (page) => fillPayment(page, "GABC"),
  },
  "send-memo": {
    path: "/app/send",
    shows: "Hash",
    act: async (page) => {
      await page.getByRole("button", { name: "Add a Memo" }).click();
      await page.getByRole("combobox", { name: "Memo type" }).click();
    },
  },
  review: { path: "/app/send", shows: "11.75 USDC", act: (page) => fillPayment(page, shop) },
  "send-no-xlm": {
    path: "/app/send",
    world: { xlm: "1.5000000" },
    shows: "Too little XLM",
    act: (page) => fillPayment(page, shop),
  },
  sent: { path: "/app/send", shows: "8.00 USDC sent", act: pay },
  unanswered: {
    path: "/app/send",
    world: { payment: "lost" },
    shows: "has no answer yet",
    act: async (page) => {
      await pay(page);
      await page.getByRole("link", { name: "Done" }).click();
    },
  },
  lookalike: {
    path: "/app/send",
    world: { paidFrom: twinOf(shop) },
    shows: "This is not the address you know",
    act: (page) => fillPayment(page, shop),
  },
  "receiver-unread": {
    path: "/app/send",
    world: { history: "down" },
    shows: "Compare every group yourself",
    act: (page) => fillPayment(page, shop),
  },
  requests: {
    path: "/app/requests",
    world: { requests: Object.values(REQUESTS) },
    shows: "24.00 taken",
  },
  "requests-none": { path: "/app/requests", shows: "Ask for an exact amount" },
  "request-new": { path: "/app/requests/new", shows: "Whoever has the link can read it" },
  "request-wrong": {
    path: "/app/requests/new",
    shows: "Ask for 0.01 USDC or more",
    act: (page) => ask(page, "0.001"),
  },
  "request-in-line": {
    path: "/app/requests/new",
    world: { refusal: { code: "busy" } },
    shows: "Others are opening too",
    act: (page) => ask(page, "25"),
  },
  "request-too-many": {
    path: "/app/requests/new",
    world: { refusal: { code: "too_many_invoices" } },
    shows: "Ten requests are open",
    act: (page) => ask(page, "25"),
  },
  "request-open": { ...requestOf("open"), shows: "Waiting for the payment" },
  "request-part": { ...requestOf("part"), shows: "1.00 is missing" },
  "request-take": {
    ...requestOf("part"),
    shows: "Take 24.00 USDC and close it?",
    act: (page) => page.getByRole("button", { name: "Take 24.00 USDC" }).click(),
  },
  "request-paid": { ...requestOf("paid"), shows: "It is in your address" },
  "request-taken": { ...requestOf("taken"), shows: "You took" },
  "request-closed": { ...requestOf("closed"), shows: "Closed without a payment" },
  pay: { ...payOf("open"), shows: "Pay 5.00 Test USDC" },
  "pay-rest": { ...payOf("part"), shows: "Pay 1.00 Test USDC" },
  "pay-paid": { ...payOf("paid"), shows: "Nobody can pay it twice" },
  "pay-closed": { ...payOf("closed"), shows: "Do not pay it" },
  "pay-unknown": { path: `/pay#${shop}`, isSignedOut: true, shows: "No request at this link" },
  "pay-cut": { path: "/pay#GABC", isSignedOut: true, shows: "This link is not complete" },
  activity: { path: "/app/activity", shows: "Received" },
  "activity-missing": { path: "/app/activity", world: { history: "down" }, shows: "Stellar isn’t answering" },
  settings: { path: "/app/settings", shows: "Stellar testnet" },
  "app-help": { path: "/app/settings/help", shows: "My deposit has not arrived" },
  "sign-out": {
    path: "/app/settings",
    shows: "Delete your key?",
    act: (page) => page.getByRole("button", { name: "Sign Out" }).click(),
  },
  key: { path: "/app/settings/key", shows: "Show Key" },
  "key-shown": {
    path: "/app/settings/key",
    shows: "Copy Key",
    act: (page) => page.getByRole("button", { name: "Show Key" }).click(),
  },
};

for (const [name, { path, world, isSignedOut = false, shows, act, ethereum }] of Object.entries(SCREENS)) {
  test(`${name} fits its window and can be used by everyone`, async ({ page }, { project }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.text().includes("Content Security Policy")) errors.push(message.text());
    });
    await createWorld(page, world, !isSignedOut);
    if (ethereum) await addEthereum(page, ethereum);
    await page.goto(path);
    await act?.(page);
    await expect(page.getByText(shows).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("h1").first()).toBeVisible();
    for (const picture of await page.locator("img:visible").all()) await picture.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready.then(() => scrollTo(0, 0)));

    // Text that is still fading in has too little contrast for a moment.
    await page.evaluate(() => {
      const ending = document
        .getAnimations()
        .filter(({ effect }) => effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY);
      return Promise.allSettled(ending.map(({ finished }) => finished));
    });

    const folder = process.env.SHOTS;
    if (folder) await page.screenshot({ path: `${folder}/${name}-${project.name}.png`, fullPage: true });

    // Before the next step, which loads the stylesheets again in a way the policy forbids.
    expect(errors).toEqual([]);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(", ")}`),
    ).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
      0,
    );
  });
}

test("a script that got into the page does not run", async ({ page }) => {
  await createWorld(page, {});
  await page.goto("/");
  const blocked = await page.evaluate(async () => {
    const seen = new Promise<string>((resolve) =>
      document.addEventListener("securitypolicyviolation", (event) => resolve(event.effectiveDirective), {
        once: true,
      }),
    );
    const script = document.createElement("script");
    script.textContent = "window.hacked = true";
    document.body.append(script);
    return { directive: await seen, hacked: "hacked" in window };
  });
  expect(blocked).toEqual({ directive: "script-src-elem", hacked: false });
});

/** Where the letterboxes start in each picture as a part of its height, and its height as a part of its width. */
const PICTURES = { phone: { start: 833 / 1720, shape: 2 }, wide: { start: 655 / 1350, shape: 0.625 } };

/** Room between the last words on the wall and the first letterbox, in pixels. */
async function roomOnTheWall(page: Page) {
  const picture = page.locator("header picture img");
  const boxes = await Promise.all(
    [picture, page.locator("header h1"), page.locator("header h1 ~ div a")].map((part) => part.boundingBox()),
  );
  const [image, ...words] = boxes.map((box) => box ?? { x: 0, y: 0, width: 0, height: 0 });
  const source = await picture.evaluate((element) => (element as HTMLImageElement).currentSrc);
  const { start, shape } = source.includes("phone") ? PICTURES.phone : PICTURES.wide;
  if (!image) return Number.NaN;
  const height = Math.max(image.height, image.width * shape);
  return image.y + image.height - height * (1 - start) - Math.max(...words.map((box) => box.y + box.height));
}

test("the words on the landing page stay off the letterboxes at every size", async ({ page }) => {
  await createWorld(page, {});
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Try It" }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  for (const width of [320, 360, 390, 519, 520, 640, 767, 768, 942, 1024, 1440, 1920, 2560]) {
    for (const height of [568, 900, 1400]) {
      await page.setViewportSize({ width, height });
      // The browser takes a moment to change to the picture for another width.
      const message = `${width} by ${height}`;
      await expect.poll(() => roomOnTheWall(page), { message }).toBeGreaterThan(16);
    }
  }
});
