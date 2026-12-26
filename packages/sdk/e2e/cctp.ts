// USDC leaves Base Sepolia and is the first deposit of a new bowrn address, through Circle's CCTP.
// Run it with `npm run test:testnet:cctp`. The first run names an address on Base Sepolia that needs test ETH and 2 test
// USDC. A run that stops half way goes on from where it was.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { contract, Horizon, Keypair, StrKey } from "@stellar/stellar-sdk";
import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  type Hex,
  http,
  parseAbi,
  parseUnits,
  toHex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { Bowrn, type Limits, TESTNET } from "../src/index.ts";
import { fileSigner } from "../src/node.ts";

const AMOUNT = parseUnits("2", 6);
/** The most Circle may keep for a transfer that takes seconds. It charges less. */
const MAX_FEE = parseUnits("0.02", 6);

const BASE = {
  domain: 6,
  usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  tokenMessenger: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
} as const;
const STELLAR = {
  domain: 27,
  rpc: "https://soroban-testnet.stellar.org",
  /** Circle's contract. It mints to itself and pays the address named in the message, in one transaction. */
  forwarder: "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ",
} as const;
const CIRCLE = "https://iris-api-sandbox.circle.com";
const FAST = 1000;

const limits: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 30 * 86_400,
};
const horizon = new Horizon.Server(TESTNET.horizon);

const FOLDER = "data/cctp";
const KEYS = {
  base: `${FOLDER}/base-sepolia.key`,
  stellar: `${FOLDER}/stellar.key`,
  burn: `${FOLDER}/burn.txt`,
};

const abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
]);

/** 24 empty bytes, the version, the length, and the address as text. */
function hookFor(address: string): Hex {
  const head = Buffer.alloc(32);
  head.writeUInt32BE(address.length, 28);
  return toHex(Buffer.concat([head, Buffer.from(address, "ascii")]));
}

async function secretIn(path: string, create: () => string) {
  if (!existsSync(path)) await writeFile(path, `${create()}\n`, { mode: 0o600, flag: "wx" });
  return (await readFile(path, "utf8")).trim();
}

async function until<T>(what: string, seconds: number, job: () => Promise<T | undefined>): Promise<T> {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const found = await job();
    if (found !== undefined) return found;
    await new Promise((done) => setTimeout(done, 3000));
  }
  throw new Error(`${what} took longer than ${seconds} s. Run it again to go on.`);
}

async function burn(recipient: string): Promise<Hex> {
  const account = privateKeyToAccount((await secretIn(KEYS.base, generatePrivateKey)) as Hex);
  const chain = { chain: baseSepolia, transport: http("https://sepolia.base.org") };
  const reader = createPublicClient(chain);
  const wallet = createWalletClient({ ...chain, account });
  const [eth, usdc] = await Promise.all([
    reader.getBalance({ address: account.address }),
    reader.readContract({ address: BASE.usdc, abi, functionName: "balanceOf", args: [account.address] }),
  ]);
  if (eth === 0n || usdc < AMOUNT) {
    throw new Error(
      `${account.address} needs test ETH and 2 test USDC on Base Sepolia. It has ${formatUnits(eth, 18)} ETH and ${formatUnits(usdc, 6)} USDC.`,
    );
  }

  const approval = await wallet.writeContract({
    address: BASE.usdc,
    abi,
    functionName: "approve",
    args: [BASE.tokenMessenger, AMOUNT],
  });
  // Two confirmations, so every node behind the public address knows the approval.
  await reader.waitForTransactionReceipt({ hash: approval, confirmations: 2 });
  const forwarder = toHex(StrKey.decodeContract(STELLAR.forwarder));
  const { request } = await reader.simulateContract({
    account,
    address: BASE.tokenMessenger,
    abi,
    functionName: "depositForBurnWithHook",
    args: [AMOUNT, STELLAR.domain, forwarder, BASE.usdc, forwarder, MAX_FEE, FAST, hookFor(recipient)],
  });
  const hash = await wallet.writeContract(request);
  await writeFile(KEYS.burn, hash);
  const { status } = await reader.waitForTransactionReceipt({ hash });
  assert.equal(status, "success", `the burn ${hash} failed`);
  return hash;
}

interface Attested {
  message: string;
  attestation: string;
}
const attested = (hash: Hex) =>
  until<Attested>("Circle's signature", 180, async () => {
    const answer = await fetch(`${CIRCLE}/v2/messages/${BASE.domain}?transactionHash=${hash}`);
    if (!answer.ok) return undefined;
    const { messages } = (await answer.json()) as { messages?: (Attested & { status: string })[] };
    const [message] = messages ?? [];
    return message?.status === "complete" ? message : undefined;
  });

/** Anyone may finish a transfer. This account pays the network and has nothing to do with the owner or bowrn. */
async function mint({ message, attestation }: Attested): Promise<string> {
  const helper = Keypair.random();
  await horizon.friendbot(helper.publicKey()).call();
  const client = await contract.Client.from({
    contractId: STELLAR.forwarder,
    networkPassphrase: TESTNET.passphrase,
    rpcUrl: STELLAR.rpc,
    publicKey: helper.publicKey(),
    ...contract.basicNodeSigner(helper, TESTNET.passphrase),
  });
  const bytes = (hex: string) => Buffer.from(hex.slice(2), "hex");
  const { mint_and_forward } = client as unknown as {
    mint_and_forward: (args: Record<string, Buffer>) => Promise<contract.AssembledTransaction<unknown>>;
  };
  const call = await mint_and_forward({ message: bytes(message), attestation: bytes(attestation) });
  const { sendTransactionResponse } = await call.signAndSend();
  assert.ok(sendTransactionResponse, "the mint was not sent");
  return sendTransactionResponse.hash;
}

await mkdir(FOLDER, { recursive: true });
const bowrn = new Bowrn({
  url: "https://bowrn.youvan.dev/api",
  sponsor: "GCEBZD4MZE53FXBOCW5IL4M2M44O6V45HJWG62CSPG67SILXNNH6W3IP",
});

async function holdings(address: string) {
  const { balances } = await horizon.loadAccount(address);
  const of = (test: (line: (typeof balances)[number]) => boolean) => balances.find(test)?.balance ?? "0";
  return {
    xlm: of((line) => line.asset_type === "native"),
    usdc: of((line) => "asset_code" in line && line.asset_code === "USDC"),
  };
}

const account = await bowrn.open({ signer: await fileSigner(KEYS.stellar), limits });
const { address } = account;
const before = await holdings(address);
console.log(`open     ${address} holds ${before.xlm} XLM and ${before.usdc} USDC`);

const saved = existsSync(KEYS.burn) ? ((await readFile(KEYS.burn, "utf8")).trim() as Hex) : undefined;
if (!saved) assert.deepEqual(before, { xlm: "0.0000000", usdc: "0.0000000" });
const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)} s`;
const burned = saved ?? (await burn(address));
console.log(`burned   https://sepolia.basescan.org/tx/${burned} ${seconds()}`);

if (before.usdc === "0.0000000") {
  const message = await attested(burned);
  console.log(`signed   by Circle ${seconds()}`);
  const minted = await mint(message);
  console.log(`arrived  https://stellar.expert/explorer/testnet/tx/${minted} ${seconds()}`);
}

await account.waitUntilActive({ timeoutMs: 120_000 });
const after = await holdings(address);
assert.equal(after.xlm, "1.6000000");
assert.ok(Number(after.usdc) >= 1.73 && Number(after.usdc) <= 1.75, `it holds ${after.usdc} USDC`);
console.log(`active   ${address} holds ${after.xlm} XLM and ${after.usdc} USDC ${seconds()}`);

await rename(KEYS.stellar, `${FOLDER}/${address}.key`);
await rm(KEYS.burn, { force: true });
