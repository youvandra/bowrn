import { Asset, Networks } from "@stellar/stellar-sdk";

export interface Network {
  passphrase: string;
  horizon: string;
  usdc: Asset;
}

export const TESTNET: Network = {
  passphrase: Networks.TESTNET,
  horizon: "https://horizon-testnet.stellar.org",
  usdc: new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"),
};

export const MAINNET: Network = {
  passphrase: Networks.PUBLIC,
  horizon: "https://horizon.stellar.org",
  usdc: new Asset("USDC", "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN"),
};
