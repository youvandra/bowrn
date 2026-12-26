import { type FeeBumpTransaction, Horizon, type Transaction } from "@stellar/stellar-sdk";
import { toUnits } from "./money.ts";
import type { Network } from "./network.ts";

export interface LedgerAccount {
  sequence: string;
  xlm: bigint;
  /** XLM above the reserve and open offers. */
  spendableXlm: bigint;
  /** Missing when the address does not accept USDC. */
  usdc?: { balance: bigint; spendable: bigint; room: bigint; limit: bigint; authorized: boolean };
  /** Entries whose reserve someone else covers. */
  sponsoredEntries: number;
  /** Anything besides the USDC line that keeps the address from closing, such as offers, signers and other assets. */
  otherEntries: number;
  memoRequired: boolean;
}

/** `applied` and `failed` are final. `rejected` never reached a ledger. `unknown` means the answer was lost. */
export type Submission =
  { outcome: "applied" } | { outcome: "failed" | "rejected"; codes: string[] } | { outcome: "unknown" };

/** The only way this package reads or writes Stellar. */
export interface Ledger {
  latest(): Promise<{ sequence: number; closedAt: number }>;
  account(address: string): Promise<LedgerAccount | undefined>;
  transaction(hash: string): Promise<{ successful: boolean } | undefined>;
  submit(transaction: Transaction | FeeBumpTransaction): Promise<Submission>;
  /** A fee per operation, in stroops, that most recent transactions would accept. */
  feePerOperation(): Promise<number>;
}

const BASE_RESERVE = 5_000_000n;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const READ_TIMEOUT_MS = 10_000;
const MIN_FEE = 1_000;
/** The most this package bids for one operation, in stroops. */
export const MAX_FEE = 100_000;
/** SEP-29: an address sets this entry to "1" when it cannot credit a payment without a memo. */
const MEMO_REQUIRED = { key: "config.memo_required", value: "MQ==" };

interface HorizonFailure {
  response?: { status?: number; data?: { extras?: { result_codes?: ResultCodes } } };
}
interface ResultCodes {
  transaction?: string;
  inner_transaction?: string;
  operations?: string[];
}

export function horizonLedger(network: Network): Ledger {
  const server = new Horizon.Server(network.horizon, {
    // Plain HTTP only on this machine, for tests and a local node.
    allowHttp: LOOPBACK.has(new URL(network.horizon).hostname),
  });

  const unlessMissing = async <T>(request: Promise<T>): Promise<T | undefined> => {
    try {
      return await request;
    } catch (error) {
      if ((error as HorizonFailure).response?.status === 404) return undefined;
      throw error;
    }
  };

  return {
    async latest() {
      const [record] = (await inTime(server.ledgers().order("desc").limit(1).call())).records;
      if (!record) throw new Error("Horizon returned no ledger.");
      return { sequence: record.sequence, closedAt: Date.parse(record.closed_at) / 1000 };
    },
    async account(address) {
      const record = await unlessMissing(inTime(server.loadAccount(address)));
      return record && readAccount(record, network);
    },
    async transaction(hash) {
      const record = await unlessMissing(inTime(server.transactions().transaction(hash).call()));
      return record && { successful: record.successful };
    },
    async submit(transaction) {
      try {
        await server.submitTransaction(transaction, { skipMemoRequiredCheck: true });
        return { outcome: "applied" };
      } catch (error) {
        return readFailure(error as HorizonFailure);
      }
    },
    async feePerOperation() {
      const { fee_charged } = await inTime(server.feeStats());
      return Math.min(MAX_FEE, Math.max(MIN_FEE, Number(fee_charged.p80)));
    },
  };
}

/** The Stellar SDK waits for an answer without an end, and whoever asked would hang with it. */
async function inTime<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Horizon did not answer in time.")), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([request, end]);
  } finally {
    clearTimeout(timer);
  }
}

function readFailure({ response }: HorizonFailure): Submission {
  const result = response?.data?.extras?.result_codes;
  if (!result) return { outcome: "unknown" };
  const reason = result.inner_transaction ?? result.transaction;
  const codes = [reason, ...(result.operations ?? []).filter((code) => code !== "op_success")];
  return {
    // Only a transaction whose operations ran and failed was recorded by the network.
    outcome: reason === "tx_failed" ? "failed" : "rejected",
    codes: codes.filter((code) => code !== undefined),
  };
}

/** The part of Horizon's account record that is read here. */
export type AccountRecord = Pick<
  Horizon.AccountResponse,
  "sequence" | "balances" | "subentry_count" | "num_sponsoring" | "num_sponsored" | "data_attr"
>;

export function readAccount(record: AccountRecord, { usdc }: Network): LedgerAccount {
  const native = record.balances.find((line) => line.asset_type === "native");
  const xlm = toUnits(native?.balance ?? "0");
  const entries = BigInt(2 + record.subentry_count + record.num_sponsoring - record.num_sponsored);
  const spendable = xlm - entries * BASE_RESERVE - toUnits(native?.selling_liabilities ?? "0");
  const account: LedgerAccount = {
    sequence: record.sequence,
    xlm,
    spendableXlm: spendable > 0n ? spendable : 0n,
    sponsoredEntries: record.num_sponsored,
    otherEntries: record.subentry_count + record.num_sponsoring,
    memoRequired: record.data_attr[MEMO_REQUIRED.key] === MEMO_REQUIRED.value,
  };
  for (const line of record.balances) {
    if (!("asset_issuer" in line) || line.asset_code !== usdc.code || line.asset_issuer !== usdc.issuer)
      continue;
    const balance = toUnits(line.balance);
    account.otherEntries -= 1;
    account.usdc = {
      balance,
      limit: toUnits(line.limit),
      spendable: balance - toUnits(line.selling_liabilities),
      room: toUnits(line.limit) - balance - toUnits(line.buying_liabilities),
      authorized: line.is_authorized,
    };
  }
  return account;
}
