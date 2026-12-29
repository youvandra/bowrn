import type { PaymentMemo, PaymentRequest } from "@bowrn/sdk";
import { toUnits } from "@bowrn/sdk/protocol";
import { MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";

const draftShape = z.object({
  to: z.string(),
  amount: z.string(),
  memoType: z.enum(["text", "id", "hash"]),
  memo: z.string(),
});
/** What the person typed, before it is checked. */
export type Draft = z.infer<typeof draftShape>;
export const EMPTY_DRAFT: Draft = { to: "", amount: "", memoType: "text", memo: "" };

export type DraftField = "to" | "amount" | "memo";
export type DraftErrors = Partial<Record<DraftField, string | undefined>>;

/** Who pays, and how much there is. */
export interface Payer {
  address: string;
  usdc: string;
}

/** What can be seen to be wrong without asking anyone, for one field. */
export function problemOf(field: DraftField, draft: Draft, payer: Payer): string | undefined {
  if (field === "to") return problemOfReceiver(tidyAddress(draft.to), payer.address);
  if (field === "amount") return problemOfAmount(draft.amount.trim(), payer.usdc);
  return problemOfMemo(draft);
}

/** An address is often copied in groups or lines, and has only capital letters. */
export function tidyAddress(text: string): string {
  const joined = text.replace(/\s/g, "");
  return /^[a-z2-7]+$/i.test(joined) ? joined.toUpperCase() : joined;
}

const isMuxed = (address: string) => StrKey.isValidMed25519PublicKey(address);

function problemOfReceiver(to: string, own: string): string | undefined {
  if (!to) return "Paste the address you are paying.";
  if (/^S[A-Z2-7]{55}$/.test(to))
    return "This is a secret key. Remove it here, and never share it with anyone.";
  if (StrKey.isValidEd25519PublicKey(to) || isMuxed(to)) {
    const account = isMuxed(to) ? MuxedAccount.fromAddress(to, "0").baseAccount().accountId() : to;
    return account === own ? "This is your own address." : undefined;
  }
  if (/^0x/i.test(to)) return "This address is on another network. A Stellar address begins with G.";
  if (StrKey.isValidContract(to)) return "This is a contract. Ask for an address that begins with G.";
  if (to.includes("*")) return "Names can’t be paid here. Ask for the address that begins with G.";
  if (/^(G[A-Z2-7]{55}|M[A-Z2-7]{68})$/.test(to)) return "This address has a wrong character. Copy it again.";
  if (/^G[A-Z2-7]*$/.test(to))
    return to.length < 56
      ? "A part of this address is missing. Copy it again."
      : "This address is too long. Copy it again.";
  return "This is not a Stellar address. One begins with G.";
}

/** Reads "1,000.50" and refuses "1,50", which means different amounts in different countries. */
export function readAmount(typed: string): string | undefined {
  const text = typed.trim().replace(/^\./, "0.").replace(/\.$/, "");
  if (/^\d{1,3}(,\d{3})+(\.\d{1,7})?$/.test(text)) return text.replaceAll(",", "");
  return /^\d{1,12}(\.\d{1,7})?$/.test(text) ? text : undefined;
}

/** Without `available` any amount will do. */
export function problemOfAmount(typed: string, available?: string): string | undefined {
  const read = readAmount(typed);
  const isTooMuch = read !== undefined && available !== undefined && toUnits(read) > toUnits(available);
  if (isTooMuch) return "That is more than you have.";
  if (typed === "" || (read !== undefined && toUnits(read) === 0n))
    return "Write an amount above zero, such as 8 or 1,000.50.";
  if (read !== undefined) return undefined;
  if (/[^\d.,]/.test(typed)) return "Write only the number, such as 8 or 1,000.50.";
  if (/^[\d,]*\.\d{8,}$/.test(typed)) return "USDC has 7 decimals at most.";
  if (/^\d{13,}(\.\d*)?$/.test(typed))
    return available ? "That is more than you have." : "That is too much for one request.";
  return "Write decimals with a point, such as 1.50.";
}

const LARGEST_ID = (1n << 64n) - 1n;
const TEXT_BYTES = 28;

function problemOfMemo({ to, memo, memoType }: Draft): string | undefined {
  const value = memo.trim();
  if (!value) return undefined;
  if (isMuxed(tidyAddress(to))) return "This address already has its memo inside. Leave this empty.";
  switch (memoType) {
    case "text": {
      if (new TextEncoder().encode(value).length <= TEXT_BYTES) return undefined;
      return value.length > TEXT_BYTES
        ? `This is ${value.length} characters. A text memo holds ${TEXT_BYTES}.`
        : "Emoji and accents take more room. Make this memo shorter.";
    }
    case "id":
      if (!/^\d+$/.test(value)) return "An ID has only digits. Choose Text for anything else.";
      return BigInt(value) > LARGEST_ID ? "This number is too large for an ID. Copy it again." : undefined;
    case "hash":
      return /^[0-9a-f]{64}$/i.test(value) ? undefined : "A hash has 64 characters, 0 to 9 and a to f.";
  }
}

export function readDraft({ to, amount, memoType, memo }: Draft): PaymentRequest | undefined {
  const read = readAmount(amount);
  if (read === undefined) return undefined;
  const value = memo.trim();
  const type: PaymentMemo["type"] = memoType;
  return { to: tidyAddress(to), amount: read, ...(value && { memo: { type, value } }) };
}

const placeOf = (address: string) => `bowrn.draft.${address}`;

/** Kept in this tab until it is paid, so a reload does not empty the form. */
export function keepDraft(address: string, draft: Draft | undefined) {
  if (draft) sessionStorage.setItem(placeOf(address), JSON.stringify(draft));
  else sessionStorage.removeItem(placeOf(address));
}

export function keptDraft(address: string): Draft {
  try {
    const kept = draftShape.safeParse(JSON.parse(sessionStorage.getItem(placeOf(address)) ?? ""));
    return kept.data ?? EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}
