import { StrKey } from "@stellar/stellar-sdk";
import {
  BaseError,
  createPublicClient,
  createWalletClient,
  custom,
  type EIP1193Provider,
  type Hex,
  parseAbi,
  toHex,
  UserRejectedRequestError,
} from "viem";
import { baseSepolia } from "viem/chains";

/** Circle's testnet contracts. The forwarder on Stellar pays the address that is written into the transfer. */
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const TOKEN_MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";
const FORWARDER = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
const STELLAR = 27;
/** Asks Circle to sign within seconds. */
const FAST = 1000;
const TRIES = 5;

const abi = parseAbi([
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)",
]);

export type Problem = "cancelled" | "no_gas" | "reverted" | "wallet";
export class BaseFailure extends Error {
  readonly problem: Problem;
  constructor(problem: Problem, cause?: unknown) {
    super(problem, { cause });
    this.problem = problem;
  }
}

/** The most Circle may keep: a tenth of a percent. It charges less. In units of 0.000001 USDC, like every amount here. */
export const feeLimitOf = (amount: bigint) => (amount + 999n) / 1000n;

/** 24 empty bytes, the version, the length, and the address as text. */
function hookFor(address: string): Hex {
  const text = new TextEncoder().encode(address);
  const hook = new Uint8Array(32 + text.length);
  new DataView(hook.buffer).setUint32(28, text.length);
  hook.set(text, 32);
  return toHex(hook);
}

/** Someone's wallet for Base. Everything is read through it as well, so this website calls no other server. */
export interface BaseWallet {
  address: Hex;
  usdc(): Promise<bigint>;
  /** Asks twice in the wallet: for the amount, and for the transfer. `onApproved` runs between them. */
  send(to: string, amount: bigint, onApproved: () => void): Promise<Hex>;
  /** Waits until Base has it. A wallet can replace a transaction to speed it up, and then its hash changes. */
  confirm(hash: Hex): Promise<Hex>;
}

export async function connect(provider: EIP1193Provider): Promise<BaseWallet> {
  const transport = custom(provider);
  const reader = createPublicClient({ chain: baseSepolia, transport });
  const wallet = createWalletClient({ chain: baseSepolia, transport });

  const [account] = await inWallet(() => wallet.requestAddresses());
  if (!account) throw new BaseFailure("wallet");
  const toBase = async () => {
    if ((await wallet.getChainId()) === baseSepolia.id) return;
    try {
      await wallet.switchChain({ id: baseSepolia.id });
    } catch (error) {
      if (isRejection(error)) throw error;
      // The wallet does not know this network yet.
      await wallet.addChain({ chain: baseSepolia });
      await wallet.switchChain({ id: baseSepolia.id });
    }
  };
  await inWallet(toBase);

  const usdc = () => reader.readContract({ address: USDC, abi, functionName: "balanceOf", args: [account] });

  const approve = async (amount: bigint) => {
    const args = [account, TOKEN_MESSENGER] as const;
    const allowed = await reader.readContract({ address: USDC, abi, functionName: "allowance", args });
    if (allowed >= amount) return;
    const hash = await wallet.writeContract({
      account,
      address: USDC,
      abi,
      functionName: "approve",
      args: [TOKEN_MESSENGER, amount],
    });
    const { status } = await reader.waitForTransactionReceipt({ hash });
    if (status !== "success") throw new BaseFailure("reverted");
  };

  /** Tried first without sending. The node behind the wallet can be a moment late to know the approval. */
  const prepare = async (to: string, amount: bigint) => {
    const forwarder = toHex(StrKey.decodeContract(FORWARDER));
    for (let tries = 1; ; tries++) {
      try {
        const { request } = await reader.simulateContract({
          account,
          address: TOKEN_MESSENGER,
          abi,
          functionName: "depositForBurnWithHook",
          args: [amount, STELLAR, forwarder, USDC, forwarder, feeLimitOf(amount), FAST, hookFor(to)],
        });
        return request;
      } catch (error) {
        if (tries === TRIES) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1_500));
      }
    }
  };

  return {
    address: account,
    usdc,
    send: (to, amount, onApproved) =>
      inWallet(async () => {
        await toBase();
        if ((await reader.getBalance({ address: account })) === 0n) throw new BaseFailure("no_gas");
        await approve(amount);
        onApproved();
        return wallet.writeContract(await prepare(to, amount));
      }),
    confirm: (hash) =>
      inWallet(async () => {
        let isCancelled = false;
        const receipt = await reader.waitForTransactionReceipt({
          hash,
          onReplaced: ({ reason }) => {
            isCancelled = reason !== "repriced";
          },
        });
        if (isCancelled) throw new BaseFailure("cancelled");
        if (receipt.status !== "success") throw new BaseFailure("reverted");
        return receipt.transactionHash;
      }),
  };
}

const isRejection = (error: unknown) =>
  error instanceof BaseError && error.walk((cause) => cause instanceof UserRejectedRequestError) !== null;

async function inWallet<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (error) {
    if (error instanceof BaseFailure) throw error;
    throw new BaseFailure(isRejection(error) ? "cancelled" : "wallet", error);
  }
}
