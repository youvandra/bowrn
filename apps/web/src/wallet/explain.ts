import { BowrnError, type BowrnErrorCode } from "@bowrn/sdk";
import { whenOf } from "../app/text.ts";

/** A failure in the words of the person using the wallet. */
export interface Failure {
  title: string;
  text?: string | undefined;
  /** `passes`: a later try can work. `stays`: something else has to change first. */
  kind: "passes" | "stays";
}

const passes = (title: string, text?: string): Failure => ({ title, text, kind: "passes" });
const stays = (title: string, text?: string): Failure => ({ title, text, kind: "stays" });

const FAILURES: Partial<Record<BowrnErrorCode, Failure>> = {
  terms_changed: stays("The terms just changed", "Read them again before you agree. Nothing was signed."),
  stale_offer: passes("That took too long", "Nothing was opened."),
  capacity_full: passes(
    "Every place is taken",
    "Nothing was signed. A place comes free when an address closes.",
  ),
  busy: passes("Many addresses are opening now", "Nothing was signed. Try again in a minute."),
  paused: passes("New addresses are paused", "Nothing was signed. Open addresses keep working."),
  not_invited: stays("This email has no invitation yet", "bowrn is by invitation for now."),
  not_allowed: stays("This address belongs to another sign-in", "Sign in with the email you used before."),
  signed_out: stays("Your sign-in has expired", "Sign in again to go on. Your USDC is not affected."),
  address_exists: stays(
    "This address is already open",
    "It was opened outside bowrn, in another Stellar wallet.",
  ),
  too_many_invoices: stays(
    "Ten requests are open",
    "Cancel one, or wait until one is paid. Nothing was signed.",
  ),
  invoice_over: stays("This request takes no more USDC"),
  not_active: passes("Send turns on after your first deposit"),
  // What is typed was explained at its field before. These are for what only the SDK refuses.
  bad_amount: stays("Write an amount above zero, such as 8 or 1,000.50."),
  bad_destination: stays("This is not a Stellar address you can pay."),
  destination_missing: stays("This address isn’t open on Stellar, so it can’t receive USDC."),
  destination_no_usdc: stays("This address doesn’t accept this amount of USDC. Ask its owner."),
  memo_required: stays("This address requires a memo. It is on the page where you copied the address."),
  bad_memo: stays("This memo doesn’t fit its type."),
  insufficient_usdc: stays("That is more than you have."),
  insufficient_xlm: stays(
    "Too little XLM for the network fee",
    "Send 1 XLM to your address from another wallet or an exchange. It lasts for at least 100 payments.",
  ),
  bad_offer: stays(
    "bowrn’s answer was refused",
    "It didn’t match what you agreed to, so nothing was signed.",
  ),
  terms_over_limit: stays(
    "bowrn’s answer was refused",
    "It asked for more than you agreed to, so nothing was signed.",
  ),
};
const UNKNOWN = passes("Something went wrong");
const OFFLINE = passes("You’re offline", "Check your connection.");

export function explain(error: unknown): Failure {
  if (!(error instanceof BowrnError)) return UNKNOWN;
  if (error.code === "unavailable")
    return navigator.onLine ? passes("bowrn isn’t answering", "It may be back in a moment.") : OFFLINE;
  if (error.code === "stellar_unavailable")
    return navigator.onLine
      ? passes("Stellar isn’t answering", "Nothing was sent. Try again in a moment.")
      : OFFLINE;
  if (error.code === "rate_limited") {
    const when = error.retryAt ? whenOf(error.retryAt) : "later";
    return passes(
      "Limit reached for now",
      `Everyone on your internet connection shares it. It works again ${when}.`,
    );
  }
  return FAILURES[error.code] ?? UNKNOWN;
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
