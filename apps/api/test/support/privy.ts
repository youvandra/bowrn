import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { SignJWT } from "jose";

const APP_ID = "test-app";
const newKeys = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const keys = newKeys();
export const PUBLIC_KEY = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
export const PRIVATE_KEY = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
export const strangerKey = newKeys().privateKey;

/** Settings of a service where people sign in. */
export const WITH_SIGN_IN = { BOWRN_PRIVY_APP_ID: APP_ID, BOWRN_PRIVY_PUBLIC_KEY: PUBLIC_KEY };

export interface Claims {
  id: string;
  addresses?: string[];
  email?: string;
  issuer?: string;
  audience?: string;
  expiresIn?: number;
  key?: KeyObject | Uint8Array;
  algorithm?: string;
}

export function sign(claims: Claims, linked?: unknown): Promise<string> {
  const { id, issuer = "privy.io", audience = APP_ID, expiresIn = 3_600 } = claims;
  return new SignJWT(linked === undefined ? { sid: "session" } : { linked_accounts: JSON.stringify(linked) })
    .setProtectedHeader({ alg: claims.algorithm ?? "ES256", typ: "JWT" })
    .setSubject(id)
    .setIssuer(issuer)
    .setAudience(audience)
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
    .sign(claims.key ?? keys.privateKey);
}

/** The two tokens of a signed-in user, in the shape Privy documents. */
export async function signIn(claims: Claims) {
  const { id, addresses = [], email = `${id}@example.com` } = claims;
  const wallet = { type: "wallet", chain_type: "stellar", wallet_client_type: "privy" };
  const linked = [
    { type: "email", address: email },
    { type: "wallet", address: "0x0000000000000000000000000000000000000001", chain_type: "ethereum" },
    ...addresses.map((address) => ({ ...wallet, address })),
  ];
  const [session, identity] = await Promise.all([sign(claims), sign(claims, linked)]);
  return { authorization: `Bearer ${session}`, "privy-id-token": identity };
}
