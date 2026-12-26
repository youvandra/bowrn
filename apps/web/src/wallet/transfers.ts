import type { Asset } from "@stellar/stellar-sdk";
import { z } from "zod";

const movement = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  amount: z.string().optional(),
  asset_code: z.string().optional(),
  asset_issuer: z.string().optional(),
});
const shape = z.object({
  _embedded: z.object({
    records: z.array(
      movement.extend({
        id: z.string(),
        transaction_hash: z.string(),
        transaction: z.object({ inner_transaction: z.object({ hash: z.string() }).optional() }).optional(),
        created_at: z.iso.datetime(),
        /** What a contract moved. A transfer from another chain arrives this way. */
        asset_balance_changes: z.array(movement).nullish(),
      }),
    ),
  }),
});

/** USDC that came or went. */
export interface Transfer {
  id: string;
  hash: string;
  at: string;
  direction: "in" | "out";
  other: string;
  amount: string;
}

/** Picks the USDC of one address out of Horizon's list of payments. */
export function transfersOf(answer: unknown, address: string, usdc: Asset): Transfer[] {
  return shape.parse(answer)._embedded.records.flatMap((record) => {
    const { id, created_at: at, asset_balance_changes: changes } = record;
    // bowrn pays the network for the opening fee with a transaction around it. The service knows the one inside.
    const hash = record.transaction?.inner_transaction?.hash ?? record.transaction_hash;
    return (changes ?? [record]).flatMap(({ from, to, amount, asset_code, asset_issuer }, index) => {
      const isUsdc = asset_code === usdc.code && asset_issuer === usdc.issuer;
      if (!isUsdc || !from || !to || !amount || (from !== address && to !== address)) return [];
      const direction = from === address ? "out" : "in";
      const other = direction === "out" ? to : from;
      return { id: changes ? `${id}-${index}` : id, hash, at, direction, other, amount };
    });
  });
}
