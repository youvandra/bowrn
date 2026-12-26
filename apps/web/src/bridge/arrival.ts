import { BowrnError } from "@bowrn/sdk";
import { skipToken, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { SignedIn } from "../session/session.ts";
import { config } from "../wallet/config.ts";

const TIMEOUT_MS = 15_000;
const POLL_MS = 3_000;
const READY_MS = 15_000;

const arrivalShape = z.object({
  state: z.enum(["leaving", "landing", "arrived", "refused"]),
  amount: z.string().optional(),
  hash: z.string().optional(),
});

/** A transfer that left Base. Saved the moment its hash is known, so a closed page does not lose sight of it. */
const savedShape = z.object({ hash: z.templateLiteral(["0x", z.string()]), amount: z.string() });
export type SavedArrival = z.infer<typeof savedShape>;

const placeOf = (address: string) => `bowrn.arrival.${address}`;

export function savedArrival(address: string): SavedArrival | undefined {
  try {
    return savedShape.safeParse(JSON.parse(localStorage.getItem(placeOf(address)) ?? "")).data;
  } catch {
    return undefined;
  }
}
export function saveArrival(address: string, arrival: SavedArrival | undefined) {
  if (arrival) localStorage.setItem(placeOf(address), JSON.stringify(arrival));
  else localStorage.removeItem(placeOf(address));
}

async function ask<T extends z.ZodType>(
  path: string,
  shape: T,
  body?: object,
  headers?: SignedIn["headers"],
): Promise<z.infer<T>> {
  try {
    const response = await fetch(config.api + path, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body && {
        method: "POST",
        headers: { "content-type": "application/json", ...(await headers?.()) },
        body: JSON.stringify(body),
      }),
    });
    if (!response.ok) throw new Error(`bowrn answered ${response.status}.`);
    return shape.parse(await response.json());
  } catch (cause) {
    throw new BowrnError("unavailable", { cause });
  }
}

/** Whether bowrn can finish a transfer now. Without that no USDC may leave Base. */
export const readReady = async () => (await ask("/v1/bridge", z.object({ ready: z.boolean() }))).ready;
export const useReady = () =>
  useQuery({ queryKey: ["bridge"], queryFn: readReady, refetchInterval: READY_MS });

/** Tells bowrn about a transfer, and hears how far it is. Repeating it changes nothing. */
export const follow = (address: string, hash: string, headers: SignedIn["headers"]) =>
  ask("/v1/arrivals", arrivalShape, { address, hash }, headers);

export const useArrival = (address: string, saved: SavedArrival | undefined, headers: SignedIn["headers"]) =>
  useQuery({
    queryKey: ["arrival", saved?.hash],
    queryFn: saved ? () => follow(address, saved.hash, headers) : skipToken,
    refetchInterval: ({ state }) =>
      state.data?.state === "arrived" || state.data?.state === "refused" ? false : POLL_MS,
  });
