import { type LedgerAccount, ledgerOfBase, toUnits } from "@bowrn/sdk/protocol";
import type { Step, View } from "./decide.ts";
import type { Invoice, Loan, SavedPermit } from "./store.ts";

/** What to do next for the address of an invoice. Decides from the ledger, like `decide`. */
export function decideInvoice(loan: Loan, invoice: Invoice, permits: SavedPermit[], view: View): Step {
  const { account, ledger, now } = view;
  // Until its ledger went by, the network refuses to close an address, and uses the permit up.
  const canClose = ledger > ledgerOfBase(loan.base);
  if (!account) return canClose ? { do: "end", state: "closed" } : { do: "wait" };
  const use = (kind: SavedPermit["kind"]): Step => {
    const permit = permits.find(
      ({ kind: found, number }) => found === kind && BigInt(number) > BigInt(account.sequence),
    );
    return permit
      ? { do: "use", permit }
      : { do: "hold", reason: `No ${kind} permit is left for this invoice.` };
  };
  if (!account.usdc) return canClose ? use("bury") : { do: "wait" };
  // It is over, so this view of the ledger is an old one.
  if (invoice.endedAt !== undefined) return { do: "wait" };
  if (!account.usdc.authorized) return { do: "hold", reason: "Circle has blocked the USDC of this invoice." };
  if (account.usdc.balance >= toUnits(invoice.amount)) return use("settle");
  // A part of the money belongs to the payee, who decides whether to wait for the rest.
  if (account.usdc.balance > 0n || now < loan.notBefore || !canClose) return { do: "wait" };
  return use("expire");
}

/** Whether a payment to this account would go through. */
export const canTake = (account: LedgerAccount | undefined, amount: string): boolean =>
  account?.usdc?.authorized === true && account.usdc.room >= toUnits(amount);

export const stateOf = ({ endedAt, hash, received }: Invoice): "open" | "paid" | "taken" | "closed" => {
  if (hash) return "paid";
  if (endedAt === undefined) return "open";
  return toUnits(received) > 0n ? "taken" : "closed";
};
