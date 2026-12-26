import {
  type Account,
  BowrnError,
  type BowrnErrorCode,
  type Payment,
  type PaymentMemo,
  type PaymentRequest,
} from "@bowrn/sdk";
import { toUnits } from "@bowrn/sdk/protocol";
import { z } from "zod";
import { explain } from "./explain.ts";

/** A signed payment, saved before it is sent. Only this one is ever sent again, so it cannot leave twice. */
const savedShape = z.object({ xdr: z.string(), hash: z.string(), to: z.string(), amount: z.string() });
export type SavedPayment = z.infer<typeof savedShape>;

const placeOf = (address: string) => `bowrn.payment.${address}`;

export function savedPayment(address: string): SavedPayment | undefined {
  try {
    return savedShape.safeParse(JSON.parse(localStorage.getItem(placeOf(address)) ?? "")).data;
  } catch {
    return undefined;
  }
}

/** Sends once. `onSigned` runs after the payment is saved and before it leaves. */
export async function send(
  account: Account,
  request: PaymentRequest,
  onSigned: (saved: SavedPayment) => void,
) {
  const { xdr, hash, submit } = await account.preparePayment(request);
  const saved = { xdr, hash, to: request.to, amount: request.amount };
  localStorage.setItem(placeOf(account.address), JSON.stringify(saved));
  onSigned(saved);
  return settled(account.address, await submit());
}

export const resume = async (account: Account, { xdr }: SavedPayment) =>
  settled(account.address, await account.resumePayment(xdr));

function settled(address: string, payment: Payment): Payment {
  if (payment.status !== "pending") localStorage.removeItem(placeOf(address));
  return payment;
}

/** What the person typed, before it is checked. */
export interface Draft {
  to: string;
  amount: string;
  memoType: PaymentMemo["type"];
  memo: string;
}
export const EMPTY_DRAFT: Draft = { to: "", amount: "", memoType: "text", memo: "" };

/** Reads "1,000.50" and refuses "1,50", which means different amounts in different countries. */
function readAmount(typed: string): string | undefined {
  const text = typed.trim();
  if (/^\d{1,3}(,\d{3})+(\.\d{1,7})?$/.test(text)) return text.replaceAll(",", "");
  return /^\d{1,12}(\.\d{1,7})?$/.test(text) ? text : undefined;
}

/** An address of an account, or one that also names a customer. Its checksum is checked before the review. */
const ADDRESS = /^(G[A-Z2-7]{55}|M[A-Z2-7]{68})$/;
const compact = (text: string) => text.replace(/\s/g, "");

export type DraftField = "to" | "amount" | "memo";
export type DraftErrors = Partial<Record<DraftField, string | undefined>>;

/** What can be seen to be wrong without asking anyone, for one field. */
export function problemOf(field: DraftField, { to, amount }: Draft, available: string): string | undefined {
  if (field === "to") {
    if (!to.trim()) return "Paste the address you are paying.";
    return ADDRESS.test(compact(to)) ? undefined : textOf("bad_destination");
  }
  if (field === "amount") {
    const read = readAmount(amount);
    if (read === undefined || toUnits(read) === 0n) return textOf("bad_amount");
    return toUnits(read) > toUnits(available) ? textOf("insufficient_usdc") : undefined;
  }
  return undefined;
}
const textOf = (code: BowrnErrorCode) => explain(new BowrnError(code)).title;

export function readDraft({ to, amount, memoType, memo }: Draft): PaymentRequest | undefined {
  const read = readAmount(amount);
  if (read === undefined) return undefined;
  const value = memo.trim();
  return { to: compact(to), amount: read, ...(value && { memo: { type: memoType, value } }) };
}
