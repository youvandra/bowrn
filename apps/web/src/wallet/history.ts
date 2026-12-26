import { config } from "./config.ts";
import { type Transfer, transfersOf } from "./transfers.ts";

const PAGE = 100;

/** Read from Stellar itself, so it works while the bowrn service is down. */
export async function readHistory(address: string): Promise<Transfer[]> {
  const url = `${config.network.horizon}/accounts/${address}/payments?order=desc&limit=${PAGE}&join=transactions`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  // Closed, or not open yet.
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Stellar answered ${response.status}.`);
  return transfersOf(await response.json(), address, config.network.usdc);
}
