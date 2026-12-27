import { type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, test } from "vitest";
import { createOpened, LIMITS, until, type World } from "./support/world.ts";

const units = async (world: World, address: string) => {
  const account = await world.ledger.account(address);
  return account && { usdc: account.usdc?.balance, xlm: account.xlm, sponsored: account.sponsoredEntries };
};

describe("an address nobody uses", () => {
  test("is paused, closed at no loss, and can be opened again", async () => {
    const world = await createOpened();
    const { sponsor, ledger, bowrn, signer, address, account, stateIs } = world;
    const before = (await ledger.account(sponsor.publicKey()))?.usdc?.balance;
    await stateIs("frozen");
    await stateIs("closed");
    expect(world.look((store) => store.reserves())).toEqual({ covered: 0, active: 0, closed: 1 });
    expect(await ledger.account(address)).toBeUndefined();
    expect((await ledger.account(sponsor.publicKey()))?.usdc?.balance).toBe(before);
    await bowrn.open({ signer, limits: LIMITS });
    await bowrn.sendTestUsdc(address);
    expect((await account.waitUntilActive()).usdc).toBe("4.7500000");
  });

  test("XLM dust from a stranger does not keep it open", async () => {
    const { ledger, address, stateIs } = await createOpened();
    ledger.giveXlm(address, "0.0000001");
    await stateIs("closed");
    expect(ledger.setAside).toEqual([]);
  });

  test.each([
    ["with its own reserve", "3", 35_000_000n],
    ["after we add the little that is missing", "1.2", 17_000_000n],
  ])("more XLM than agreed: the owner keeps the address, %s", async (_name, xlm, left) => {
    const world = await createOpened();
    world.ledger.giveXlm(world.address, xlm);
    await world.stateIs("active");
    expect(await units(world, world.address)).toMatchObject({ xlm: left, sponsored: 0 });
  });

  test("more XLM than agreed during the pause: the pause is lifted with it", async () => {
    const world = await createOpened({ BOWRN_GRACE_SECONDS: "60" });
    await world.stateIs("frozen");
    world.ledger.giveXlm(world.address, "2");
    await world.stateIs("active");
    world.ledger.deposit(world.address, "500");
    expect(await units(world, world.address)).toEqual({
      usdc: 5_000_000_000n,
      xlm: 25_000_000n,
      sponsored: 0,
    });
  });

  test("no permit works once the owner has the address, not even one from a stolen copy", async () => {
    const world = await createOpened();
    const { ledger, sponsor, address, config } = world;
    const { passphrase } = config().network;
    const copy = world.look((store) => store.permits(1));
    expect(copy).toHaveLength(10);
    ledger.giveXlm(address, "500");
    await world.stateIs("active");
    ledger.deposit(address, "0.25");
    ledger.skip(86_400 * 60);
    const outcomes: string[] = [];
    for (const { xdr } of copy) {
      const permit = TransactionBuilder.fromXDR(xdr, passphrase) as Transaction;
      permit.sign(sponsor);
      const outer = TransactionBuilder.buildFeeBumpTransaction(sponsor, "1000", permit, passphrase);
      outer.sign(sponsor);
      const result = await ledger.submit(outer);
      outcomes.push("codes" in result ? result.codes.join() : result.outcome);
    }
    // The network answers the one that was used with its first result.
    expect(outcomes.sort()).toEqual(["applied", ...Array(9).fill("tx_bad_seq")]);
    expect(await units(world, address)).toMatchObject({ usdc: 2_500_000n, xlm: 5_005_000_000n });
  });

  test("XLM that arrives just before the closing is given back", async () => {
    const world = await createOpened();
    const { ledger, address, stateIs } = world;
    ledger.onMerge = () => ledger.giveXlm(address, "2");
    await stateIs("closed");
    await until(() => ledger.setAside.length > 0);
    expect(ledger.setAside).toEqual([{ address, amount: "2.0000000" }]);
    await until(() => world.look((store) => store.owedRefunds().length === 0));
  });

  test("a deposit just before the pause is still settled", async () => {
    const world = await createOpened();
    let once = true;
    world.horizon.fate = (kind) => {
      if (kind === "freeze" && once) world.ledger.deposit(world.address, "100");
      if (kind === "freeze") once = false;
      return "normal";
    };
    await world.stateIs("active");
    expect(await units(world, world.address)).toEqual({ usdc: 997_500_000n, xlm: 16_000_000n, sponsored: 0 });
  });

  test("its owner restores it while it is paused", async () => {
    const { bowrn, signer, address, account, stateIs, ledger } = await createOpened({
      BOWRN_GRACE_SECONDS: "60",
    });
    await stateIs("frozen");
    await expect(bowrn.sendTestUsdc(address)).rejects.toMatchObject({ code: "destination_no_usdc" });
    await bowrn.restore({ signer, limits: LIMITS });
    expect((await account.status()).state).toBe("waiting");
    ledger.deposit(address, "3");
    expect((await account.waitUntilActive()).usdc).toBe("2.7500000");
  });
});
