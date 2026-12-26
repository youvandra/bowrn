import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, onTestFinished, test, vi } from "vitest";
import { Bridge } from "../src/bridge.ts";
import { type Prepared, type Rails, readTransfer } from "../src/cctp.ts";
import { Store } from "../src/store.ts";
import { createOpened, createWorld, PATIENT } from "./support/world.ts";

/** What Circle signed for testnet transaction 13d712db: 2 USDC from Base Sepolia, 0.00026 kept by Circle. */
const MESSAGE = Buffer.from(
  "00000001000000060000001b5b07881b147285757990b7dfc9913749e514f66b5ae9d9b4e651b3ab9dcdaf690000000000000000000000008fe6b999dc680ccfdd5bf7eb0974218be2542daada6f9ee0786c812344d82817ef19b648b4af120f8bd10bf658e6b99eacff24b83de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e000003e8000003e800000001000000000000000000000000036cbd53842c5426634e7929541ec2318f3dcf7e3de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e00000000000000000000000000000000000000000000000000000000001e8480000000000000000000000000a8a87554d2ac470f01477d414f5f0304ea6ef9b80000000000000000000000000000000000000000000000000000000000004e200000000000000000000000000000000000000000000000000000000000000104000000000000000000000000000000000000000000000000000000000062cb920000000000000000000000000000000000000000000000000000000000000038474349415a4746505845363434504f5a4744545935595134435237575751453353584a45364a554754354543484a4153424936514d594448",
  "hex",
);
const OWNER = "GCIAZGFPXE644POZGDTY5YQ4CR7WWQE3SXJE6JUGT5ECHJASBI6QMYDH";
const BURN = `0x${"ab".repeat(32)}`;
const changed = (at: number, bytes: Buffer | number[]) => {
  const copy = Buffer.from(MESSAGE);
  copy.set(bytes, at);
  return copy;
};
const amountOf = (units: number) => {
  const word = Buffer.alloc(32);
  word.writeUInt32BE(units, 28);
  return word;
};

test("reads whom a transfer is for and what arrives", () => {
  expect(readTransfer(MESSAGE)).toMatchObject({ to: OWNER, amount: 1_999_740n });
  expect(readTransfer(MESSAGE).nonce.toString("hex")).toMatch(/^5b07881b.{56}$/);
});

test.for([
  ["another chain of origin", changed(4, [0, 0, 0, 1])],
  ["another destination", changed(8, [0, 0, 0, 1])],
  ["another contract that may finish it", changed(108, [1])],
  ["another contract that receives it", changed(184, [1])],
  ["an address with a wrong letter", changed(376 + 40, [65])],
  ["a length that does not fit", changed(376 + 31, [55])],
  ["a message cut short", MESSAGE.subarray(0, 400)],
] as const)("refuses %s", ([, message]) => {
  expect(() => readTransfer(message)).toThrow();
});

type Fate = "applied" | "answer lost" | "never arrived" | "failed";

/** Circle and Stellar, as far as a transfer sees them. */
class FakeRails implements Rails {
  signed = true;
  isSeen = true;
  message = MESSAGE;
  fate: Fate = "applied";
  /** How often USDC reached the owner. The real contract refuses a second time. */
  arrived = 0;
  sent: string[] = [];
  /** Throws once at this call, as if the process ended there. */
  crashAt: keyof Rails | undefined;
  readonly #outcomes = new Map<string, "applied" | "failed">();

  #step(name: keyof Rails) {
    if (this.crashAt !== name) return;
    this.crashAt = undefined;
    throw new Error("the process ended");
  }
  async check() {
    this.#step("check");
  }
  async attested() {
    this.#step("attested");
    const signed = this.signed ? { message: this.message, attestation: Buffer.alloc(130) } : undefined;
    return { isSeen: this.isSeen, signed };
  }
  async isUsed() {
    this.#step("isUsed");
    return this.arrived > 0;
  }
  async prepare(): Promise<Prepared> {
    this.#step("prepare");
    if (this.arrived > 0) throw new Error("the message was used");
    const hash = String(this.sent.length + 1).padStart(64, "0");
    return { hash, xdr: hash, expiresAt: Math.floor(Date.now() / 1000) + 60 };
  }
  async send(xdr: string) {
    this.#step("send");
    this.sent.push(xdr);
    if (this.fate === "never arrived") throw new Error("no connection");
    this.#outcomes.set(xdr, this.fate === "failed" ? "failed" : "applied");
    if (this.fate !== "failed") this.arrived++;
    if (this.fate === "answer lost") throw new Error("no answer");
  }
  async outcome(hash: string) {
    this.#step("outcome");
    return this.#outcomes.get(hash) ?? "missing";
  }
}

async function createBridge() {
  vi.useFakeTimers({ toFake: ["Date"] });
  const folder = await mkdtemp(join(tmpdir(), "bowrn-bridge-"));
  const path = join(folder, "bowrn.db");
  Store.create(path, { network: "testnet", sponsor: "S", issuer: "I" }).close();
  const rails = new FakeRails();
  const payer = { spendableXlm: 1_000_000_000n };
  let store: Store;
  let bridge: Bridge;
  const restart = () => {
    store?.close();
    store = Store.open(path);
    // Every address counts as opened here. That one is asked for at all has a test below.
    vi.spyOn(store, "loanOf").mockImplementation((address) =>
      address === OWNER ? ({ id: 1 } as ReturnType<Store["loan"]>) : undefined,
    );
    const ledger = { account: async () => payer } as unknown as ConstructorParameters<
      typeof Bridge
    >[0]["ledger"];
    bridge = new Bridge({ rails, ledger, payer: OWNER, store, log: () => undefined });
  };
  restart();
  onTestFinished(async () => {
    vi.useRealTimers();
    store.close();
    await rm(folder, { recursive: true });
  });
  /** Works for a while, a few seconds at a time. */
  const work = async (seconds: number) => {
    for (let passed = 0; passed < seconds; passed += 3) {
      await bridge.cycle();
      vi.setSystemTime(Date.now() + 3_000);
    }
  };
  return {
    rails,
    payer,
    restart,
    work,
    follow: (address = OWNER, burn = BURN) => bridge.follow(burn, address),
    isReady: () => bridge.isReady(),
    alarms: () => store.alarms().map(({ key }) => key),
  };
}

test("a transfer lands once Circle has signed, and says how far it is", async () => {
  const { rails, follow, work } = await createBridge();
  rails.signed = false;
  expect(follow()).toEqual({ state: "leaving" });
  await work(30);
  expect(follow()).toEqual({ state: "leaving" });
  rails.signed = true;
  await work(9);
  expect(follow()).toEqual({ state: "arrived", amount: "1.9997400", hash: "1".padStart(64, "0") });
  await work(60);
  expect(rails.arrived).toBe(1);
});

const STEPS = ["attested", "isUsed", "prepare", "send", "outcome"] as const;
const FATES = ["applied", "answer lost", "never arrived", "failed"] as const;
test.for(STEPS.flatMap((step) => FATES.map((fate) => [step, fate] as const)))(
  "ended at %s while a transfer is %s, it arrives exactly once",
  async ([step, fate]) => {
    const { rails, follow, work, restart } = await createBridge();
    follow();
    rails.crashAt = step;
    rails.fate = fate;
    await work(6);
    restart();
    await work(30);
    // What went wrong on the way is over, and the first transaction has run out of time.
    rails.fate = "applied";
    await work(240);
    expect(follow()).toMatchObject({ state: "arrived", amount: "1.9997400" });
    expect(rails.arrived).toBe(1);
  },
);

test("one that may still be applied is never replaced", async () => {
  const { rails, follow, work } = await createBridge();
  follow();
  rails.fate = "never arrived";
  await work(60);
  expect(rails.sent).toHaveLength(1);
  await work(60);
  expect(rails.sent.length).toBeGreaterThan(1);
});

test("a transfer that Stellar keeps refusing is tried less and less, and the operator hears of it", async () => {
  const { rails, follow, work, alarms } = await createBridge();
  follow();
  rails.fate = "failed";
  await work(600);
  expect(rails.sent.length).toBeLessThan(18);
  expect(alarms()).toEqual([`arrival-${BURN}`]);
  rails.fate = "applied";
  await work(90);
  expect(follow()).toMatchObject({ state: "arrived" });
  expect(alarms()).toEqual([]);
});

test("one that somebody else finished counts as arrived", async () => {
  const { rails, follow, work } = await createBridge();
  follow();
  rails.arrived = 1;
  await work(6);
  expect(follow()).toEqual({ state: "arrived", amount: "1.9997400" });
  expect(rails.sent).toEqual([]);
});

test("whoever names the transfer of someone else learns nothing and changes nothing", async () => {
  const { follow, work } = await createBridge();
  const stranger = Keypair.random().publicKey();
  follow(stranger);
  await work(9);
  expect(() => follow(stranger)).toThrow(expect.objectContaining({ code: "not_found" }));
  expect(follow()).toMatchObject({ state: "arrived" });
});

test.for([
  ["of less than 1 USDC", changed(216, amountOf(900_000))],
  ["for an address that was not opened here", changed(376 + 32, Buffer.from(Keypair.random().publicKey()))],
] as const)("a transfer %s is refused", async ([, message]) => {
  const { rails, follow, work } = await createBridge();
  rails.message = message;
  follow();
  await work(9);
  expect(follow()).toMatchObject({ state: "refused" });
  expect(rails.sent).toEqual([]);
});

test("made up transactions leave by themselves, and real ones wait as long as they need", async () => {
  const { rails, follow, work, isReady } = await createBridge();
  rails.signed = false;
  rails.isSeen = false;
  for (let index = 0; index < 100; index++) follow(OWNER, `0x${String(index).padStart(64, "0")}`);
  expect(await isReady()).toBe(false);
  expect(() => follow()).toThrow(expect.objectContaining({ code: "busy" }));
  await work(1_100);
  expect(await isReady()).toBe(true);

  rails.isSeen = true;
  follow();
  await work(1_500);
  rails.signed = true;
  await work(90);
  expect(follow()).toMatchObject({ state: "arrived" });
});

test("nothing may start while Circle is silent or the network fee cannot be paid", async () => {
  const { rails, payer, isReady, alarms } = await createBridge();
  expect(await isReady()).toBe(true);
  vi.setSystemTime(Date.now() + 20_000);
  rails.crashAt = "check";
  expect(await isReady()).toBe(false);
  vi.setSystemTime(Date.now() + 20_000);
  payer.spendableXlm = 1n;
  expect(await isReady()).toBe(false);
  expect(alarms()).toEqual(["bridge-xlm"]);
  vi.setSystemTime(Date.now() + 20_000);
  payer.spendableXlm = 1_000_000_000n;
  expect(await isReady()).toBe(true);
  expect(alarms()).toEqual([]);
});

const ask = (url: string, body: object) =>
  fetch(`${url}/v1/arrivals`, { method: "POST", body: JSON.stringify(body) });

test("a service without the key says so before anything leaves", async () => {
  const { service, address } = await createOpened(PATIENT);
  expect(await (await fetch(`${service.url}/v1/bridge`)).json()).toEqual({ ready: false });
  expect((await ask(service.url, { address, hash: BURN })).status).toBe(403);
});

test("mainnet refuses the key", async () => {
  const { config, env, folder } = await createWorld();
  Object.assign(env, { BOWRN_NETWORK: "mainnet", BOWRN_BRIDGE_KEY_FILE: join(folder, "faucet") });
  expect(config).toThrow("remove BOWRN_BRIDGE_KEY_FILE");
});
