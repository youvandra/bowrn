import { expect, type Page, test } from "@playwright/test";
import { addEthereum, BURN } from "./ethereum.ts";
import { address, createWorld, STATES } from "./world.ts";

const STELLAR_HASH = "c".repeat(64);
const open = async (page: Page) => {
  await page.goto("/app/receive");
  await page.getByRole("link", { name: "From Base" }).click();
};
const bring = async (page: Page, amount = "5") => {
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByLabel("Amount in USDC").fill(amount);
  await page.getByRole("button", { name: "Bring USDC" }).click();
};
const heading = (page: Page, name: string) => page.getByRole("heading", { name });

test("USDC from Base goes to this address, and the page follows it until it is there", async ({ page }) => {
  const world = await createWorld(page, { status: STATES.waiting, arrival: { state: "leaving" } });
  const sent = await addEthereum(page);
  await open(page);
  await bring(page);
  await expect(heading(page, "Bringing 5.00 USDC")).toBeVisible();
  await expect(page.getByText("You can close this page")).toBeVisible();
  const [approval, transfer, ...more] = await sent();
  expect(more).toEqual([]);
  // Exactly this amount, for Circle's contract only.
  expect(approval?.data).toBe(
    `0x095ea7b3${"8fe6b999dc680ccfdd5bf7eb0974218be2542daa".padStart(64, "0")}${(5_000_000).toString(16).padStart(64, "0")}`,
  );
  expect(transfer?.to.toLowerCase()).toBe("0x8fe6b999dc680ccfdd5bf7eb0974218be2542daa");
  expect(transfer?.data).toContain(Buffer.from(address, "ascii").toString("hex"));
  expect(world.arrivals).toContainEqual({ address, hash: BURN });

  world.arrival = { state: "landing", amount: "4.9993500", hash: STELLAR_HASH };
  await expect(page.getByRole("listitem").filter({ hasText: "It arrives on Stellar" })).toHaveClass(
    /font-medium/,
  );
  world.status = STATES.active;
  world.arrival = { state: "arrived", amount: "4.9993500", hash: STELLAR_HASH };
  await expect(heading(page, "4.99935 USDC arrived")).toBeVisible();
  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.getByText("19.75")).toBeVisible();
  await open(page);
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
});

test("a transfer goes on after a reload, and while bowrn is silent", async ({ page }) => {
  const world = await createWorld(page, { arrival: "down" });
  const sent = await addEthereum(page);
  await open(page);
  await bring(page);
  await expect(page.getByText("bowrn isn’t answering").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("You can close this page")).toHaveCount(0);
  expect(await sent()).toHaveLength(2);
  world.arrival = { state: "leaving" };
  await page.reload();
  await expect(heading(page, "Bringing 5.00 USDC")).toBeVisible();
  await expect(page.getByText("You can close this page")).toBeVisible();
  expect(world.arrivals.at(-1)).toEqual({ address, hash: BURN });
  expect(await sent()).toHaveLength(0);
});

test("nothing leaves Base while bowrn cannot finish a transfer", async ({ page }) => {
  const world = await createWorld(page, { isBridgeReady: false });
  const sent = await addEthereum(page);
  await open(page);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByLabel("Amount in USDC").fill("5");
  await page.getByRole("button", { name: "Not available right now" }).click({ force: true });
  await expect(page.getByText("bowrn can’t finish transfers right now")).toBeVisible();

  // It stops being ready after the page has looked, and before the button is pressed.
  world.isBridgeReady = true;
  await page.reload();
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByLabel("Amount in USDC").fill("5");
  await expect(page.getByRole("button", { name: "Bring USDC" })).toBeEnabled();
  world.isBridgeReady = false;
  await page.getByRole("button", { name: "Bring USDC" }).click();
  await expect(page.getByText("No USDC left Base.")).toBeVisible();
  expect(await sent()).toEqual([]);
});

for (const [name, behaviour, says, count] of [
  ["a no to the amount", { refuses: 1 }, "Cancelled in your wallet", 0],
  ["a no to the transfer", { refuses: 2 }, "Cancelled in your wallet", 1],
  ["no ETH for the fee", { eth: 0 }, "You need a little ETH on Base Sepolia", 0],
  ["a transfer that Base refuses", { reverts: true }, "Base refused the transfer", 2],
] as const) {
  test(`${name} leads back to the amount, with nothing on its way`, async ({ page }) => {
    await createWorld(page);
    const sent = await addEthereum(page, behaviour);
    await open(page);
    await bring(page);
    await expect(page.getByText(says)).toBeVisible();
    await expect(page.getByRole("button", { name: "Bring USDC" })).toBeVisible();
    expect(await sent()).toHaveLength(count);
    await page.reload();
    await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  });
}

test("an amount approved before is not asked for again", async ({ page }) => {
  await createWorld(page);
  const sent = await addEthereum(page, { isApproved: true });
  await open(page);
  await bring(page);
  await expect(heading(page, "Bringing 5.00 USDC")).toBeVisible();
  expect(await sent()).toHaveLength(1);
});

test("an amount is checked before the wallet is asked", async ({ page }) => {
  await createWorld(page);
  const sent = await addEthereum(page);
  await open(page);
  await bring(page, "0.5");
  await expect(page.getByText("The smallest transfer is 1 USDC.")).toBeVisible();
  for (const [amount, says] of [
    ["21", "That is more than you have on Base."],
    ["1.1234567", "USDC has 6 decimals on Base."],
    ["1,5", "Write an amount, such as 5 or 1,000.50."],
  ] as const) {
    await page.getByLabel("Amount in USDC").fill(amount);
    await page.getByRole("button", { name: "Bring USDC" }).click();
    await expect(page.getByText(says)).toBeVisible();
  }
  expect(await sent()).toEqual([]);
});

test("the wallet that was chosen is remembered", async ({ page }) => {
  await createWorld(page);
  await addEthereum(page, { others: ["Phantom", "OKX Wallet"] });
  await open(page);
  const choice = page.getByRole("combobox", { name: "Wallet" });
  await expect(choice).toHaveText("MetaMask");
  await choice.click();
  await page.getByRole("option", { name: "OKX Wallet" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.reload();
  await expect(choice).toHaveText("OKX Wallet");
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("20.00 available on Base")).toBeVisible();
});

test("a wallet can be chosen with the keys alone", async ({ page }) => {
  await createWorld(page);
  await addEthereum(page, { others: ["Phantom", "OKX Wallet", "HashPack"] });
  await open(page);
  const choice = page.getByRole("combobox", { name: "Wallet" });
  const list = page.getByRole("listbox", { name: "Wallet" });
  await choice.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { selected: true })).toHaveText("MetaMask");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(choice).toHaveText("MetaMask");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.press("Space");
  await expect(choice).toHaveText("Phantom");
  await page.keyboard.type("ha");
  await page.keyboard.press("Enter");
  await expect(choice).toHaveText("HashPack");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(list).toHaveCount(0);
  await expect(choice).toHaveText("HashPack");
});
