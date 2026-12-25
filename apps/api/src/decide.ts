import { type LedgerAccount, ledgerOfBase, toUnits } from "@bowrn/sdk/protocol";
import type { Loan, SavedPermit } from "./store.ts";

/** What to do next for one address. `hold` waits for a person and says why. */
export type Step =
  | { do: "wait" }
  | { do: "end"; state: "active" | "closed" }
  | { do: "use"; permit: SavedPermit }
  | { do: "topup"; amount: bigint }
  | { do: "revoke"; gap: bigint }
  | { do: "hold"; reason: string };

export interface View {
  /** Undefined when the address is not on the ledger. */
  account: LedgerAccount | undefined;
  /** The ledger the account was read from. */
  ledger: number;
  now: number;
}

/** What an address must hold for itself: two reserves for the account and one for its USDC line. */
const OWN_RESERVE = 15_000_000n;
/** Most XLM we add to get a covered reserve of 1.5 XLM back. */
const MAX_GAP = 5_000_000n;
/** After this many burned repayments something is wrong that another try will not fix. */
const MAX_BURNED = 2;

const WAIT: Step = { do: "wait" };
const hold = (reason: string): Step => ({ do: "hold", reason });

export const isFrozen = (loan: Loan, account: LedgerAccount) =>
  account.usdc?.limit === toUnits(loan.terms.maxLeftUsdc);

/** Decides from the ledger alone, so it gives the same answer after a restart. */
export function decide(loan: Loan, permits: SavedPermit[], view: View): Step {
  const { account, ledger, now } = view;
  const settledIn = ledger > ledgerOfBase(loan.base);
  // Until then, a missing address can just as well be a server that is a little behind.
  if (!account) return settledIn ? { do: "end", state: "closed" } : WAIT;
  if (account.sponsoredEntries === 0) return { do: "end", state: "active" };

  const next = (kind: SavedPermit["kind"]) =>
    permits.find((permit) => permit.kind === kind && BigInt(permit.number) > BigInt(account.sequence));
  const balance = account.usdc?.balance ?? 0n;
  if (balance >= toUnits(loan.terms.fee) && !loan.toppedUp) return repay(loan, account, next("repay"));

  if (now < loan.notBefore || !settledIn) return WAIT;
  // The closing would take more than the owner agreed to, so they keep the address and we take our reserve back.
  if (account.xlm > toUnits(loan.terms.maxLeftXlm)) return revoke(account);
  if (!isFrozen(loan, account)) return use(next("freeze"), "The owner used up every permit without paying.");
  return close(loan, account, next("close"), now);
}

function repay(loan: Loan, account: LedgerAccount, permit: SavedPermit | undefined): Step {
  if (!account.usdc?.authorized) return hold("Circle has blocked the USDC of this address.");
  if (loan.burned >= MAX_BURNED && !loan.allowed)
    return hold("Two repayments failed. Find out why, then retry.");
  return use(permit, "A deposit arrived but no repay permit is left. The owner has to restore the address.");
}

function revoke(account: LedgerAccount): Step {
  const gap = account.spendableXlm >= OWN_RESERVE ? 0n : OWN_RESERVE - account.spendableXlm;
  return gap > MAX_GAP
    ? hold("Too little XLM to hand the reserve over, too much to close.")
    : { do: "revoke", gap };
}

function close(loan: Loan, account: LedgerAccount, permit: SavedPermit | undefined, now: number): Step {
  if (!permit) return hold("The address is paused but no closing permit is left.");
  if (account.otherEntries > 0) return hold("The address holds other entries, so it cannot close.");
  if (now < (loan.frozenAt ?? now) + loan.terms.graceSeconds) return WAIT;
  // A closing permit takes this exact amount, and fails on any other.
  const missing = toUnits(loan.terms.maxLeftUsdc) - (account.usdc?.balance ?? 0n);
  if (missing === 0n) return { do: "use", permit };
  return loan.toppedUp ? hold("The USDC added for closing was moved out.") : { do: "topup", amount: missing };
}

const use = (permit: SavedPermit | undefined, otherwise: string): Step =>
  permit ? { do: "use", permit } : hold(otherwise);
