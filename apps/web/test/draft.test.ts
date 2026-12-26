import { Account, Keypair, MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { type Draft, EMPTY_DRAFT, problemOf, readDraft } from "../src/wallet/draft.ts";

const own = Keypair.random().publicKey();
const shop = Keypair.random().publicKey();
const muxed = (address: string) => new MuxedAccount(new Account(address, "0"), "42").accountId();
const payer = { address: own, usdc: "19.7500000" };

test.each([
  ["nothing", "", "Paste the address"],
  ["their own address", own, "your own address"],
  ["their own address with a customer", muxed(own), "your own address"],
  ["a secret key", Keypair.random().secret(), "secret key"],
  ["an address of Ethereum", "0x52908400098527886E0F7030069857D2E4169EE7", "another network"],
  ["a contract", StrKey.encodeContract(Buffer.alloc(32, 7)), "a contract"],
  ["a name", "someone*example.com", "Names"],
  ["a wrong character", shop.slice(0, 55) + (shop.endsWith("A") ? "B" : "A"), "wrong character"],
  ["an address cut short", shop.slice(0, 40), "missing"],
  ["two letters", "GA", "missing"],
  ["an address and a letter", `${shop}A`, "too long"],
  ["a word", "hello", "not a Stellar address"],
])("paying %s is explained", (_name, to, text) => {
  expect(problemOf("to", { ...EMPTY_DRAFT, to }, payer)).toContain(text);
});

test.each([
  ["as it is", shop, shop],
  ["in groups", shop.replace(/(.{4})/g, "$1 "), shop],
  ["in small letters", shop.toLowerCase(), shop],
  ["with a customer", muxed(shop), muxed(shop)],
])("an address %s is read", (_name, to, read) => {
  const draft = { ...EMPTY_DRAFT, to, amount: "1" };
  expect(problemOf("to", draft, payer)).toBeUndefined();
  expect(readDraft(draft)?.to).toBe(read);
});

test.each([
  ["", "above zero"],
  ["0", "above zero"],
  [".", "above zero"],
  ["1,50", "with a point"],
  ["1.2.3", "with a point"],
  ["$5", "only the number"],
  ["-5", "only the number"],
  ["1.12345678", "7 decimals"],
  ["20", "more than you have"],
  ["99999999999999", "more than you have"],
])("the amount %j is explained", (amount, text) => {
  expect(problemOf("amount", { ...EMPTY_DRAFT, amount }, payer)).toContain(text);
});

test.each([
  ["8", "8"],
  [".5", "0.5"],
  ["5.", "5"],
  ["0,001.50", "0001.50"],
  ["19.7500000", "19.7500000"],
])("the amount %j is read", (amount, read) => {
  expect(problemOf("amount", { ...EMPTY_DRAFT, amount }, payer)).toBeUndefined();
  expect(readDraft({ ...EMPTY_DRAFT, to: shop, amount })?.amount).toBe(read);
});

test.each<[string, Partial<Draft>, string | undefined]>([
  ["none", { memo: "" }, undefined],
  ["28 characters", { memo: "a".repeat(28) }, undefined],
  ["29 characters", { memo: "a".repeat(29) }, "29 characters"],
  ["emoji", { memo: "💗".repeat(8) }, "Emoji"],
  ["an ID", { memoType: "id", memo: "18446744073709551615" }, undefined],
  ["an ID that is too large", { memoType: "id", memo: "18446744073709551616" }, "too large"],
  ["an ID with letters", { memoType: "id", memo: "12a" }, "only digits"],
  ["a hash", { memoType: "hash", memo: "aB".repeat(32) }, undefined],
  ["a short hash", { memoType: "hash", memo: "ab" }, "64 characters"],
  ["a second memo", { to: muxed(shop), memo: "42" }, "already has its memo"],
])("a memo: %s", (_name, part, text) => {
  const problem = problemOf("memo", { ...EMPTY_DRAFT, to: shop, ...part }, payer);
  if (text) expect(problem).toContain(text);
  else expect(problem).toBeUndefined();
});
