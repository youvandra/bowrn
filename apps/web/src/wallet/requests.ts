import type { Invoice } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { useQuery } from "@tanstack/react-query";
import { useSignedIn } from "../session/session.ts";
import { problemOfAmount, readAmount } from "./draft.ts";
import { createBowrn, useBowrn } from "./wallet.ts";

export const requestsKey = (address: string | undefined) => ["requests", address] as const;
const EVERY_MS = 5_000;

/** What this address has asked for, newest first. */
export function useRequests() {
  const { address, signer } = useSignedIn();
  const bowrn = useBowrn();
  return useQuery({
    queryKey: requestsKey(address),
    queryFn: async () => bowrn.account({ signer: await signer() }).invoices(),
    refetchInterval: EVERY_MS,
  });
}

/** One request, for whoever pays it. Nobody has to sign in for that. */
export const useRequest = (address: string) =>
  useQuery<Invoice>({
    queryKey: ["request", address],
    queryFn: () => createBowrn().invoice(address),
    refetchInterval: ({ state }) => (state.data && state.data.state !== "open" ? false : 3_000),
  });

export const missingOf = ({ amount, received }: Invoice) => {
  const missing = toUnits(amount) - toUnits(received);
  return fromUnits(missing > 0n ? missing : 0n);
};
export const hasPart = ({ state, received }: Invoice) => state === "open" && toUnits(received) > 0n;

/** What can be seen to be wrong with an amount somebody asks for. */
export function problemOfRequest(typed: string): string | undefined {
  const read = readAmount(typed);
  const isTooSmall = read !== undefined && toUnits(read) > 0n && toUnits(read) < toUnits("0.01");
  return isTooSmall ? "Ask for 0.01 USDC or more." : problemOfAmount(typed.trim());
}

export const LONGEST_NOTE = 60;

/**
 * What a request is for is part of its link and stays in this browser. It is written after the "#", which a browser
 * sends to nobody, so neither bowrn nor Stellar ever learns it.
 */
export const linkTo = (address: string, note: string | undefined) =>
  `${location.origin}/pay#${address}${note ? `/${encodeURIComponent(note)}` : ""}`;

export function readLink(hash: string): { address: string; note: string | undefined } {
  const [address = "", written = ""] = hash.replace(/^#/, "").split("/");
  try {
    return { address, note: decodeURIComponent(written).trim().slice(0, LONGEST_NOTE) || undefined };
  } catch {
    return { address, note: undefined };
  }
}

const NOTES = "bowrn.request-notes";

function readNotes(): Record<string, unknown> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(NOTES) ?? "{}");
    return typeof kept === "object" && kept !== null ? { ...kept } : {};
  } catch {
    return {};
  }
}
export function noteOf(address: string): string | undefined {
  const note = readNotes()[address];
  return typeof note === "string" ? note : undefined;
}
export const keepNote = (address: string, note: string) =>
  localStorage.setItem(NOTES, JSON.stringify({ ...readNotes(), [address]: note }));
export const forgetNotes = () => localStorage.removeItem(NOTES);
