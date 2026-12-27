import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { config } from "./config.ts";
import { useOpenings } from "./wallet.ts";

const EVERY_MS = 15_000;
const TIMEOUT_MS = 8_000;
/** Stellar closes a ledger about every five seconds. */
const FRESH_MS = 60_000;

const ask = (url: string) => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });

const count = z.number().int().nonnegative();
const reservesShape = z.object({ reserves: z.object({ covered: count, active: count, closed: count }) });

/** Asked from this browser, so it says what this person can reach. */
export function useHealth() {
  const every = { refetchInterval: EVERY_MS, retry: false } as const;
  const service = useQuery({
    ...every,
    queryKey: ["health", "service"],
    queryFn: async () => (await ask(`${config.api}/readyz`)).ok,
  });
  const openings = useOpenings();
  const reserves = useQuery({
    ...every,
    queryKey: ["health", "reserves"],
    queryFn: async () => reservesShape.parse(await (await ask(`${config.api}/v1/status`)).json()).reserves,
  });
  const stellar = useQuery({
    ...every,
    queryKey: ["health", "stellar"],
    queryFn: async () => {
      const answer = await (await ask(`${config.network.horizon}/ledgers?order=desc&limit=1`)).json();
      return Date.now() - Date.parse(answer._embedded.records[0].closed_at) < FRESH_MS;
    },
  });
  return { service, openings, reserves, stellar };
}
