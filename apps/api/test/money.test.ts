import { TESTNET } from "@bowrn/sdk";
import { Operation } from "@stellar/stellar-sdk";
import { describe, expect, test } from "vitest";
import { sendAs } from "./support/owner.ts";
import { createOpened, PATIENT, until } from "./support/world.ts";

describe("the sponsor's money", () => {
  test("USDC added for a closing is added once, even if the owner moves it out", async () => {
    const world = await createOpened();
    const { horizon, ledger, signer, address, sponsor } = world;
    ledger.giveXlm(address, "0.5");
    let topups = 0;
    horizon.fate = (kind) => {
      if (kind === "topup") topups++;
      return kind === "close" ? "before" : "normal";
    };
    await until(async () => (await ledger.account(address))?.usdc?.balance === 2_500_000n);
    const { usdc } = TESTNET;
    const out = Operation.payment({ destination: sponsor.publicKey(), asset: usdc, amount: "0.25" });
    expect(await sendAs(signer, world, out)).toEqual({ outcome: "applied" });
    horizon.fate = (kind) => {
      if (kind === "topup") topups++;
      return "normal";
    };
    await until(() =>
      world.look((store) => store.alarms().some(({ message }) => message.includes("moved out"))),
    );
    expect(topups).toBe(1);
  });

  test("no permit is used while a deposit cannot be settled", async () => {
    const world = await createOpened(PATIENT);
    const { ledger, horizon, address, stateIs } = world;
    let repays = 0;
    horizon.fate = (kind) => {
      if (kind === "repay") repays++;
      return "normal";
    };
    ledger.setAuthorized(address, false);
    ledger.deposit(address, "5");
    await until(() =>
      world.look((store) => store.alarms().some(({ message }) => message.includes("Circle"))),
    );
    expect(repays).toBe(0);
    ledger.setAuthorized(address, true);
    await stateIs("active");
    expect(repays).toBe(1);
    expect(world.look((store) => store.alarms())).toEqual([]);
  });

  test("an owner who uses up every permit is reported, and keeps a place", async () => {
    const world = await createOpened();
    const { signer, address } = world;
    const { sequence = "0" } = (await world.ledger.account(address)) ?? {};
    const past = Operation.bumpSequence({ bumpTo: (BigInt(sequence) + 20_000_000n).toString() });
    expect(await sendAs(signer, world, past)).toEqual({ outcome: "applied" });
    await until(() =>
      world.look((store) => store.alarms().some(({ message }) => message.includes("every permit"))),
    );
    expect(world.look((store) => store.places(0).open)).toBe(1);
  });
});
