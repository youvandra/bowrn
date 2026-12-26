import { MAINNET, TESTNET } from "@bowrn/sdk";
import { z } from "zod";
import { isTestnet } from "../isTestnet.ts";

const text = z.string().trim();
const shape = z.object({
  VITE_BOWRN_NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
  VITE_BOWRN_API: z.url(),
  VITE_BOWRN_SPONSOR: text.regex(/^G[A-Z2-7]{55}$/, "not a Stellar address"),
  VITE_PRIVY_APP_ID: text.optional(),
  VITE_KEY_EXPORT: z.enum(["yes", "no"]).default("no"),
});

function readConfig() {
  const parsed = shape.safeParse(import.meta.env);
  if (!parsed.success)
    throw new Error(`The wallet's settings are not valid.\n${z.prettifyError(parsed.error)}`);
  const values = parsed.data;
  if (!isTestnet && !values.VITE_PRIVY_APP_ID)
    throw new Error("On mainnet the wallet needs VITE_PRIVY_APP_ID.");
  return {
    isTestnet,
    network: isTestnet ? TESTNET : MAINNET,
    networkName: isTestnet ? "Stellar testnet" : "Stellar",
    api: values.VITE_BOWRN_API,
    sponsor: values.VITE_BOWRN_SPONSOR,
    privyAppId: values.VITE_PRIVY_APP_ID || undefined,
    canExportKey: values.VITE_KEY_EXPORT === "yes",
    explorer: `https://stellar.expert/explorer/${isTestnet ? "testnet" : "public"}/tx/`,
  };
}

export const config = readConfig();
