import { type AddressStatus, Bowrn, BowrnError, type Terms } from "@bowrn/sdk";
import { fromUnits, horizonLedger } from "@bowrn/sdk/protocol";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { type SignedIn, useSignedIn } from "../session/session.ts";
import { config } from "./config.ts";
import { readHistory } from "./history.ts";

export const createBowrn = (headers?: SignedIn["headers"]) =>
  new Bowrn({
    url: config.api,
    sponsor: config.sponsor,
    network: config.network,
    ...(headers && { headers }),
  });

export function useBowrn(): Bowrn {
  const { headers } = useSignedIn();
  return useMemo(() => createBowrn(headers), [headers]);
}

/** Null where bowrn has not opened this address. */
export type Status = AddressStatus | null;
export const statusKey = (address: string | undefined) => ["status", address] as const;

const WAITING_MS = 3_000;
const SETTLED_MS = 5_000;
const HISTORY_MS = 15_000;

export function useStatus() {
  const { address } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  return useQuery<Status>({
    // A new key gets a new address. The page stays while its status is read.
    placeholderData: keepPreviousData,
    queryKey: statusKey(address),
    queryFn: () =>
      address ? readStatus(bowrn, address, client.getQueryData<Status>(statusKey(address))) : null,
    refetchInterval: ({ state }) => (state.data?.state === "waiting" ? WAITING_MS : SETTLED_MS),
  });
}

/** Looks up an address before anyone is signed in. Null where bowrn has not opened it. */
export const findAddress = (address: string) => readStatus(createBowrn(), address, undefined);

/** Nothing is signed here, so the key is not needed. */
async function readStatus(bowrn: Bowrn, address: string, last: Status | undefined): Promise<Status> {
  try {
    return await bowrn.account({ signer: { address, sign: refuse } }).status();
  } catch (error) {
    if (!(error instanceof BowrnError)) throw error;
    if (error.code === "not_found") return null;
    const active = error.code === "unavailable" && (await readActive(address).catch(() => undefined));
    if (!active) throw error;
    return { ...active, events: last?.events ?? [] };
  }
}

const ledger = horizonLedger(config.network);

/** An active address does not depend on bowrn: Stellar alone knows what it holds. */
async function readActive(address: string) {
  const account = await ledger.account(address);
  if (!account?.usdc || account.sponsoredEntries > 0) return undefined;
  const { usdc, xlm } = account;
  return { address, state: "active" as const, usdc: fromUnits(usdc.balance), xlm: fromUnits(xlm) };
}
const refuse = () => Promise.reject(new Error("Reading a status signs nothing."));

export function useHistory(address: string) {
  return useQuery({
    queryKey: ["history", address],
    queryFn: () => readHistory(address),
    refetchInterval: HISTORY_MS,
  });
}

const OPENINGS_MS = 15_000;

/** Whether there is a place for a new address. Known before anyone presses a button, and kept up to date. */
export const useOpenings = () =>
  useQuery({
    queryKey: ["openings"],
    queryFn: () => createBowrn().openings(),
    refetchInterval: OPENINGS_MS,
  });

export function useTerms() {
  const bowrn = useBowrn();
  return useQuery<Terms>({ queryKey: ["terms"], queryFn: () => bowrn.terms() });
}
