/** Stellar amounts have seven decimals. Everything is computed in whole units of 0.0000001. */
const UNIT = 10_000_000n;
const LARGEST = 9_223_372_036_854_775_807n;
const AMOUNT = /^(\d{1,12})(?:\.(\d{1,7}))?$/;

/** Reads "8", "8.5" or "8.5000000". Returns undefined for anything else, so callers choose the error. */
export function parseAmount(text: string): bigint | undefined {
  const match = AMOUNT.exec(text);
  if (!match) return undefined;
  const units = BigInt(match[1] ?? "0") * UNIT + BigInt((match[2] ?? "").padEnd(7, "0"));
  return units > LARGEST ? undefined : units;
}

/** For amounts already checked at the boundary. */
export function toUnits(text: string): bigint {
  const units = parseAmount(text);
  if (units === undefined) throw new RangeError(`Not a Stellar amount: ${text}`);
  return units;
}

export function fromUnits(units: bigint): string {
  if (units < 0n) throw new RangeError("An amount cannot be negative.");
  return `${units / UNIT}.${(units % UNIT).toString().padStart(7, "0")}`;
}
