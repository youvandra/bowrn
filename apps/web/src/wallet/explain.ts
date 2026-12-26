import { BowrnError, type BowrnErrorCode } from "@bowrn/sdk";

/** What went wrong, for the person using the wallet. */
const TEXTS: Partial<Record<BowrnErrorCode, string>> = {
  terms_changed: "The terms just changed. Read them again. Nothing was signed.",
  stale_offer: "That took too long, so nothing was opened. Try again.",
  capacity_full: "bowrn is covering as many addresses as it can right now. Nothing was signed.",
  paused: "New addresses are paused for now. Existing ones keep working. Nothing was signed.",
  not_invited: "bowrn is by invitation for now, and this email has none yet.",
  not_allowed:
    "This address belongs to another sign-in. Sign out, then sign in with the email you used before.",
  signed_out: "Your sign-in has expired. Sign out, then sign in again.",
  address_exists: "This address is already open on Stellar, outside bowrn.",
  not_active: "Send turns on after your first deposit.",
  rate_limited: "Too many requests. Wait a moment and try again.",
  bad_amount: "Write an amount above zero, such as 8 or 1,000.50.",
  bad_destination: "This is not a Stellar address you can pay.",
  destination_missing: "This address isn’t open on Stellar, so it can’t receive USDC.",
  destination_no_usdc: "This address doesn’t accept this amount of USDC. Ask its owner.",
  memo_required: "This address requires a memo. It is on the page where you copied the address.",
  bad_memo: "This memo doesn’t fit its type.",
  insufficient_usdc: "That is more than you have.",
  insufficient_xlm: "There is too little spare XLM for the network cost.",
  unavailable: "bowrn or Stellar isn’t answering. Try again in a moment.",
};
const SAFE_REFUSAL = "bowrn’s answer didn’t match what you agreed to, so nothing was signed.";

export function explain(error: unknown): string {
  if (!(error instanceof BowrnError)) return "Something went wrong. Try again.";
  if (error.code === "bad_offer" || error.code === "terms_over_limit") return SAFE_REFUSAL;
  return TEXTS[error.code] ?? "Something went wrong. Try again.";
}

const FIELDS: Partial<Record<BowrnErrorCode, "to" | "amount" | "memo">> = {
  bad_destination: "to",
  destination_missing: "to",
  destination_no_usdc: "to",
  bad_amount: "amount",
  insufficient_usdc: "amount",
  bad_memo: "memo",
  memo_required: "memo",
};

/** The field a failed check belongs to. */
export const fieldOf = (error: unknown) => (error instanceof BowrnError ? FIELDS[error.code] : undefined);
