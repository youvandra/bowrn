import { z } from "zod";
import { config } from "./config.ts";

const shape = z.object({
  _embedded: z.object({
    records: z.array(
      z.object({
        id: z.string(),
        type: z.string(),
        transaction_hash: z.string(),
        transaction: z.object({ inner_transaction: z.object({ hash: z.string() }).optional() }).optional(),
        created_at: z.iso.datetime(),
        from: z.string().optional(),
        to: z.string().optional(),
        amount: z.string().optional(),
        asset_code: z.string().optional(),
        asset_issuer: z.string().optional(),
      }),
    ),
  }),
});

/** USDC that came or went. Read from Stellar itself, so it works while the bowrn service is down. */
export interface Transfer {
  id: string;
  hash: string;
  at: string;
  direction: "in" | "out";
  other: string;
  amount: string;
}

const PAGE = 100;

export async function readHistory(address: string): Promise<Transfer[]> {
  const url = `${config.network.horizon}/accounts/${address}/payments?order=desc&limit=${PAGE}&join=transactions`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  // Closed, or not open yet.
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Stellar answered ${response.status}.`);
  const { usdc } = config.network;
  return shape.parse(await response.json())._embedded.records.flatMap((record) => {
    const { id, created_at: at, from, to, amount } = record;
    // bowrn pays the network for the opening fee with a transaction around it. The service knows the one inside.
    const hash = record.transaction?.inner_transaction?.hash ?? record.transaction_hash;
    const isUsdc = record.asset_code === usdc.code && record.asset_issuer === usdc.issuer;
    if (!isUsdc || !from || !to || !amount) return [];
    const direction = from === address ? "out" : "in";
    return { id, hash, at, direction, other: direction === "out" ? to : from, amount };
  });
}
