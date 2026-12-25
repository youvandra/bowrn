// The whole life of an address on Stellar's testnet, with throwaway keys and seconds instead of days.
// Run it with `npm run test:testnet`. It takes about two minutes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { Bowrn, type Limits, type Signer, TESTNET, type Terms } from "../src/index.ts";
import { horizonLedger } from "../src/ledger.ts";
import { TestService } from "../test/support/service.ts";

const TERMS: Terms = {
  fee: "0.25",
  xlmReceived: "1.6",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  idleSeconds: 8,
  graceSeconds: 5,
};
const limits: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 8,
};

const horizon = new Horizon.Server(TESTNET.horizon);
const ledger = horizonLedger(TESTNET);
let passed = 0;

async function check(claim: string, job: () => Promise<string | undefined>) {
  const seen = await job();
  passed++;
  console.log(`PASS ${claim}${seen ? ` [${seen}]` : ""}`);
}

/** A new testnet account that holds USDC, bought with friendbot's XLM. */
async function fundedKey(usdc: string): Promise<Keypair> {
  const key = Keypair.random();
  const address = key.publicKey();
  await horizon.friendbot(address).call();
  const builder = new TransactionBuilder(await horizon.loadAccount(address), {
    fee: "2000",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(Operation.changeTrust({ asset: TESTNET.usdc }))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: "3000",
        destination: address,
        destAsset: TESTNET.usdc,
        destAmount: usdc,
      }),
    )
    .setTimeout(60)
    .build();
  builder.sign(key);
  const { outcome, ...rest } = await ledger.submit(builder);
  assert.equal(outcome, "applied", `could not buy test USDC: ${JSON.stringify(rest)}`);
  return key;
}

const signerOf = (key: Keypair): Signer => ({
  address: key.publicKey(),
  sign: async (hash) => key.sign(hash),
});

/** Payments the network recorded from one address to another. */
async function paymentsBetween(from: string, to: string) {
  const { records } = await horizon.payments().forAccount(from).limit(50).call();
  return records.filter((record) => "to" in record && record.to === to && record.from === from);
}

const [sponsor, shop] = await Promise.all([fundedKey("30"), fundedKey("1")]);
const service = new TestService({ sponsor, ledger, network: TESTNET, terms: TERMS });
const url = await service.start();
const folder = await mkdtemp(join(tmpdir(), "bowrn-e2e-"));

/** Runs program.ts until it prints a line that starts with `killAt`, then kills it. Without one, lets it finish. */
async function runProgram(killAt?: string): Promise<string[]> {
  const child = spawn(process.execPath, [join(import.meta.dirname, "program.ts")], {
    env: {
      ...process.env,
      BOWRN_URL: url,
      BOWRN_SPONSOR: sponsor.publicKey(),
      BOWRN_LIMITS: JSON.stringify(limits),
      FOLDER: folder,
      SHOP: shop.publicKey(),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = new Promise<NodeJS.Signals | number | null>((resolve) => {
    child.once("exit", (code, signal) => resolve(signal ?? code));
  });
  const lines: string[] = [];
  for await (const line of createInterface({ input: child.stdout })) {
    lines.push(line);
    if (killAt && line.startsWith(killAt)) child.kill("SIGKILL");
  }
  assert.equal(await exited, killAt ? "SIGKILL" : 0, `the program ended early: ${lines.join(", ")}`);
  return lines;
}

async function killedProgram() {
  let address = "";
  await check("a program killed right after opening", async () => {
    const [first = ""] = await runProgram("opened");
    address = first.replace("address ", "");
    const account = await ledger.account(address);
    assert.equal(account?.xlm, 0n);
    assert.equal(account.sponsoredEntries, 3);
    return `${address} is open with 0 XLM`;
  });
  await check("the next run, killed while it pays", async () => {
    await new Bowrn({ url, sponsor: sponsor.publicKey() }).sendTestUsdc(address);
    const lines = await runProgram("sending");
    assert.equal(lines[0], `address ${address}`);
    return "same address, deposit arrived, payment saved";
  });
  await check("the third run finishes: one address, one payment", async () => {
    const lines = await runProgram();
    const paid = JSON.parse(lines.at(-1)?.replace("paid ", "") ?? "{}") as { status?: string; hash?: string };
    assert.ok(lines.includes("resuming"));
    assert.equal(paid.status, "confirmed");
    assert.equal(service.opened, 1);
    assert.equal((await paymentsBetween(address, shop.publicKey())).length, 1);
    // 5 arrived, 0.25 was the fee and 2 went to the shop.
    const account = await ledger.account(address);
    assert.equal(account?.usdc?.balance, 27_500_000n);
    assert.equal(account.sponsoredEntries, 0);
    return paid.hash;
  });
}

async function unusedAddress() {
  const bowrn = new Bowrn({ url, sponsor: sponsor.publicKey() });
  const signer = signerOf(Keypair.random());
  const account = await bowrn.open({ signer, limits });
  await check("an unused address is paused and refuses a deposit", async () => {
    assert.deepEqual(await service.freeze(signer.address), { outcome: "applied" });
    assert.equal((await account.status()).state, "frozen");
    await assert.rejects(bowrn.sendTestUsdc(signer.address), { code: "destination_no_usdc" });
    return account.address;
  });
  await check("its owner restores it with 0 XLM", async () => {
    await bowrn.restore({ signer, limits });
    assert.equal((await account.status()).state, "waiting");
    assert.ok(((await ledger.account(signer.address))?.usdc?.room ?? 0n) > 10_000_000_000n);
    return account.address;
  });
  await check("unused again, it is paused and closed", async () => {
    await service.freeze(signer.address);
    assert.deepEqual(await service.close(signer.address), { outcome: "applied" });
    assert.equal(await ledger.account(signer.address), undefined);
    return (await account.status()).state;
  });
  await check("the same key opens it again, and a deposit activates it", async () => {
    await bowrn.open({ signer, limits });
    await bowrn.sendTestUsdc(signer.address);
    const { state, usdc, xlm } = await account.waitUntilActive({ timeoutMs: 120_000 });
    assert.deepEqual({ usdc, xlm }, { usdc: "4.7500000", xlm: "1.6000000" });
    return state;
  });
}

const started = Date.now();
try {
  await killedProgram();
  await unusedAddress();
  await check("the sponsor covers nobody's reserve any more", async () => {
    const { num_sponsoring } = await horizon.loadAccount(sponsor.publicKey());
    assert.equal(num_sponsoring, 0);
    return undefined;
  });
  console.log(`${passed} checks passed in ${Math.round((Date.now() - started) / 1000)} s`);
} finally {
  await service.stop();
  await rm(folder, { recursive: true });
}
