import { readAmount } from "../wallet/draft.ts";

/** USDC has six decimals on Base, and seven on Stellar. */
const DECIMALS = 6;
/** The service finishes nothing smaller. */
const LEAST = 1_000_000n;

/** In units of 0.000001 USDC. */
export function unitsOf(typed: string): bigint | undefined {
  const [whole = "", decimals = ""] = readAmount(typed)?.split(".") ?? [];
  if (!whole || decimals.length > DECIMALS) return undefined;
  return BigInt(whole + decimals.padEnd(DECIMALS, "0"));
}

export function textOf(units: bigint): string {
  const digits = units.toString().padStart(DECIMALS + 1, "0");
  return `${digits.slice(0, -DECIMALS)}.${digits.slice(-DECIMALS)}`;
}

export function problemOfTransfer(typed: string, available: bigint): string | undefined {
  const units = unitsOf(typed);
  if (units === undefined) {
    return readAmount(typed) ? "USDC has 6 decimals on Base." : "Write an amount, such as 5 or 1,000.50.";
  }
  if (units < LEAST) return "The smallest transfer is 1 USDC.";
  return units > available ? "That is more than you have on Base." : undefined;
}
