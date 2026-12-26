import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { createWorld, LIMITS, PATIENT, until, type World } from "./support/world.ts";

const MANY = { ...PATIENT, BOWRN_TEST_PAYMENTS_PER_DAY: "100" };

const openMany = (world: World, url: string, count: number) =>
  Promise.all(
    Array.from({ length: count }, () => world.client(url).open({ signer: randomSigner(), limits: LIMITS })),
  );

test.concurrent("people who ask at the same moment share a payment", async ({ onTestFinished }) => {
  const world = await createWorld(MANY, { onTestFinished });
  const { url } = await world.start();
  const [blocked, ...people] = await openMany(world, url, 13);
  world.ledger.setAuthorized(blocked?.address ?? "", false);
  let payments = 0;
  const { submit } = world.ledger;
  world.ledger.submit = (transaction) => {
    if ("operations" in transaction && transaction.operations[0]?.type === "payment") payments++;
    return submit.call(world.ledger, transaction);
  };

  const bowrn = world.client(url);
  const [refused, ...paid] = await Promise.allSettled(
    [blocked, ...people].map((account) => bowrn.sendTestUsdc(account?.address ?? "")),
  );
  // One that cannot be paid does not spoil it for the others.
  expect(refused).toMatchObject({ status: "rejected", reason: { code: "destination_no_usdc" } });
  expect(paid.every(({ status }) => status === "fulfilled")).toBe(true);
  for (const account of people) expect((await account.waitUntilActive()).usdc).toBe("4.7500000");
  expect(payments).toBeLessThan(5);
});

test.concurrent("an empty faucet blames nobody, and tells the operator", async ({ onTestFinished }) => {
  const world = await createWorld(MANY, { onTestFinished });
  const faucet = world.config().faucet?.publicKey() ?? "";
  world.ledger.fund(faucet, { xlm: "100", usdc: "7" });
  const { url } = await world.start();
  const [first = "", second = "", third = ""] = (await openMany(world, url, 3)).map(({ address }) => address);
  const alarms = () => world.look((store) => store.alarms().map(({ key }) => key));

  const bowrn = world.client(url);
  await bowrn.sendTestUsdc(first);
  expect(alarms()).toContain("faucet");
  await expect(bowrn.sendTestUsdc(second)).rejects.toMatchObject({ code: "unavailable" });
  world.ledger.deposit(faucet, "500");
  await bowrn.sendTestUsdc(third);
  expect(alarms()).not.toContain("faucet");
});

test.concurrent("test money is for addresses opened here, and has a limit for everybody", async ({
  onTestFinished,
}) => {
  const world = await createWorld({ ...MANY, BOWRN_TEST_PAYMENTS_TOTAL: "2" }, { onTestFinished });
  const { url } = await world.start();
  const [first, second] = await openMany(world, url, 2);
  const bowrn = world.client(url);
  const stranger = randomSigner().address;
  world.ledger.fund(stranger, { usdc: "0" });
  await expect(bowrn.sendTestUsdc(stranger)).rejects.toMatchObject({ code: "not_found" });

  await bowrn.sendTestUsdc(first?.address ?? "");
  await until(async () => (await first?.status())?.state === "active");
  // The quickstart asks again each time it runs.
  await bowrn.sendTestUsdc(first?.address ?? "");
  await expect(bowrn.sendTestUsdc(second?.address ?? "")).rejects.toMatchObject({ code: "rate_limited" });
});
