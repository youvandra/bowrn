import type { Account, Payment, PaymentRequest } from "@bowrn/sdk";
import { z } from "zod";

/** A signed payment, saved before it is sent. Only this one is ever sent again, so it cannot leave twice. */
const savedShape = z.object({
  xdr: z.string(),
  hash: z.string(),
  to: z.string(),
  amount: z.string(),
  memo: z.string().optional(),
});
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
  const saved = { xdr, hash, to: request.to, amount: request.amount, memo: request.memo?.value };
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
