import {
  type AccountRecord,
  horizonLedger,
  type Ledger,
  type LedgerAccount,
  type Network,
  readAccount,
  toUnits,
} from "@bowrn/sdk/protocol";
import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { z } from "zod";

const READ_TIMEOUT_MS = 10_000;
/** Horizon itself gives up after about 60 seconds. Past this, the answer counts as lost. */
const SUBMIT_TIMEOUT_MS = 30_000;
const PAGE = 200;

const page = <T extends z.ZodType>(record: T) =>
  z.object({ _embedded: z.object({ records: z.array(record) }) });
const accountShape = z.looseObject({
  id: z.string(),
  paging_token: z.string(),
  sequence: z.string(),
  subentry_count: z.number(),
  num_sponsoring: z.number(),
  num_sponsored: z.number(),
  balances: z.array(z.looseObject({ asset_type: z.string(), balance: z.string() })),
  data: z.record(z.string(), z.string()),
});
const effectShape = z.looseObject({
  type: z.string(),
  account: z.string(),
  asset_type: z.string().optional(),
  amount: z.string().optional(),
});
const bookShape = z.object({ asks: z.array(z.object({ price: z.string(), amount: z.string() })) });

export interface Snapshot {
  ledger: number;
  accounts: Map<string, LedgerAccount>;
}

/** What the service needs from Stellar beyond the SDK's own ledger. */
export interface Chain extends Ledger {
  /** Every address whose reserve this sponsor covers, in one request. */
  sponsored(sponsor: string): Promise<Snapshot>;
  /** XLM an applied transaction paid to an account. */
  xlmReceived(hash: string, account: string): Promise<bigint>;
}

export function horizonChain(network: Network): Chain {
  const ledger = horizonLedger(network);
  return {
    ...ledger,
    submit: (transaction: Transaction | FeeBumpTransaction) =>
      Promise.race([ledger.submit(transaction), lostAfter(SUBMIT_TIMEOUT_MS)]),
    async sponsored(sponsor) {
      const accounts = new Map<string, LedgerAccount>();
      let sequence = 0;
      for (let cursor = ""; ; ) {
        const query = `sponsor=${sponsor}&limit=${PAGE}${cursor && `&cursor=${cursor}`}`;
        const { data, headers } = await read(`${network.horizon}/accounts?${query}`, page(accountShape));
        // The first page is the oldest view, so it decides how recent the whole list is.
        sequence ||= Number(headers.get("latest-ledger"));
        if (!sequence) throw new Error("Horizon did not say which ledger it answered from.");
        const { records } = data._embedded;
        for (const record of records) {
          const known = { ...record, data_attr: record.data } as unknown as AccountRecord;
          accounts.set(record.id, readAccount(known, network));
        }
        const last = records.at(-1);
        if (!last || records.length < PAGE) return { ledger: sequence, accounts };
        cursor = last.paging_token;
      }
    },
    async xlmReceived(hash, account) {
      const { data } = await read(
        `${network.horizon}/transactions/${hash}/effects?limit=200`,
        page(effectShape),
      );
      return data._embedded.records
        .filter(({ type, asset_type, ...effect }) => {
          return type === "account_credited" && asset_type === "native" && effect.account === account;
        })
        .reduce((sum, { amount = "0" }) => sum + toUnits(amount), 0n);
    },
  };
}

/** USDC needed to buy an amount of XLM on Stellar's own market now. Undefined when too little is for sale. */
export async function costOfXlm(xlm: number, { horizon, usdc }: Network): Promise<number | undefined> {
  const pair = `selling_asset_type=native&buying_asset_type=credit_alphanum4&buying_asset_code=${usdc.code}&buying_asset_issuer=${usdc.issuer}`;
  const { data } = await read(`${horizon}/order_book?${pair}&limit=20`, bookShape);
  let missing = xlm;
  let cost = 0;
  for (const { price, amount } of data.asks) {
    const taken = Math.min(missing, Number(amount));
    cost += taken * Number(price);
    missing -= taken;
    if (missing <= 0) return cost;
  }
  return undefined;
}

async function read<T extends z.ZodType>(
  url: string,
  shape: T,
): Promise<{ data: z.infer<T>; headers: Headers }> {
  const response = await fetch(url, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Horizon answered ${response.status}.`);
  return { data: shape.parse(await response.json()), headers: response.headers };
}

const lostAfter = (milliseconds: number) =>
  new Promise<{ outcome: "unknown" }>((resolve) => {
    setTimeout(() => resolve({ outcome: "unknown" }), milliseconds).unref();
  });
