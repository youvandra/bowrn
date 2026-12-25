import { Keypair } from "@stellar/stellar-sdk";
import { onTestFinished } from "vitest";
import { Bowrn, type Limits, type Signer, TESTNET, type Terms } from "../../src/index.ts";
import { FakeLedger } from "./ledger.ts";
import { TestService } from "./service.ts";

const DAY = 86_400;

export const TERMS: Terms = {
  fee: "0.25",
  xlmReceived: "1.6",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  idleSeconds: 30 * DAY,
  graceSeconds: 7 * DAY,
};
export const LIMITS: Limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 30 * DAY,
};

export interface CountingSigner extends Signer {
  signed: number;
}

export function randomSigner(pair = Keypair.random()): CountingSigner {
  const signer: CountingSigner = {
    address: pair.publicKey(),
    signed: 0,
    async sign(hash) {
      signer.signed++;
      return pair.sign(hash);
    },
  };
  return signer;
}

/** A running service on a fake ledger, stopped when the test ends. */
export async function createWorld() {
  const sponsor = Keypair.random();
  const ledger = new FakeLedger();
  ledger.fund(sponsor.publicKey(), { xlm: "1000", usdc: "1000" });
  const service = new TestService({ sponsor, ledger, network: TESTNET, terms: TERMS });
  const url = await service.start();
  onTestFinished(() => service.stop());
  /** A new client, as after a restart of the program. */
  const connect = () => new Bowrn({ url, sponsor: sponsor.publicKey(), ledger });
  return { sponsor, ledger, service, connect, bowrn: connect() };
}
