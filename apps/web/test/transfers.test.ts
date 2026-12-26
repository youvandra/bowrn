import { TESTNET } from "@bowrn/sdk";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { transfersOf } from "../src/wallet/transfers.ts";

const own = Keypair.random().publicKey();
const shop = Keypair.random().publicKey();
const FORWARDER = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
const usdc = { asset_code: TESTNET.usdc.code, asset_issuer: TESTNET.usdc.issuer };
const at = "2026-12-26T18:41:30Z";

const read = (record: object) =>
  transfersOf(
    { _embedded: { records: [{ id: "7", transaction_hash: "aa", created_at: at, ...record }] } },
    own,
    TESTNET.usdc,
  );

test("a payment is in or out", () => {
  expect(read({ ...usdc, from: shop, to: own, amount: "5.0000000" })).toEqual([
    { id: "7", hash: "aa", at, direction: "in", other: shop, amount: "5.0000000" },
  ]);
  expect(read({ ...usdc, from: own, to: shop, amount: "1.0000000" })).toMatchObject([
    { direction: "out", other: shop },
  ]);
});

// The shape of testnet transaction 13d712db, which brought USDC from Base Sepolia.
test("USDC from another chain is listed once, with what arrived", () => {
  const changes = [
    { asset_code: "USDCALLCCTP", asset_issuer: shop, from: FORWARDER, amount: "1.9997400" },
    { ...usdc, type: "mint", to: FORWARDER, amount: "1.9997400" },
    { ...usdc, type: "mint", to: shop, amount: "0.0002600" },
    { ...usdc, type: "transfer", from: FORWARDER, to: own, amount: "1.9997400" },
  ];
  expect(read({ asset_balance_changes: changes })).toEqual([
    { id: "7-3", hash: "aa", at, direction: "in", other: FORWARDER, amount: "1.9997400" },
  ]);
});

test("another token with the same name is left out", () => {
  expect(read({ asset_code: "USDC", asset_issuer: shop, from: shop, to: own, amount: "9" })).toEqual([]);
});
