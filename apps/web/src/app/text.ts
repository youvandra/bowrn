/** "19.7500000" is shown as "19.75". Nothing is ever rounded: further decimals stay visible. */
export function readable(amount: string, leastDecimals = 2): string {
  const [whole = "0", decimals = ""] = amount.split(".");
  const kept = decimals.replace(/0+$/, "").padEnd(leastDecimals, "0");
  return BigInt(whole).toLocaleString("en-US") + (kept && `.${kept}`);
}

/** Stellar's own coin: "1.6 XLM", held together on one line. */
export const xlmOf = (amount: string) => `${readable(amount, 0)}\u00a0XLM`;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
export const dayOf = (iso: string) => day.format(new Date(iso)).replace(" ", "\u00a0");
export const timeOf = (iso: string) => time.format(new Date(iso));
export const dayAndTime = (iso: string) => `${dayOf(iso)}, ${timeOf(iso)}`;

/** A moment ahead, in the middle of a sentence. */
export function whenOf(date: Date, now = new Date()): string {
  if (date.getTime() - now.getTime() < 90_000) return "in a moment";
  const days = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000,
  );
  const at = `at ${time.format(date)}`;
  return days === 0 ? at : days === 1 ? `tomorrow ${at}` : `on ${dayOf(date.toISOString())} ${at}`;
}

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;
