import { hashOf, type Network } from "@bowrn/sdk/protocol";
import {
  Contract,
  type Keypair,
  rpc,
  StrKey,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { z } from "zod";

/** Circle's testnet. The numbers are its names for the two chains. */
const CIRCLE = "https://iris-api-sandbox.circle.com";
const RPC = "https://soroban-testnet.stellar.org";
const BASE = 6;
const STELLAR = 27;
/** Mints to itself and pays the address named in the message, in one transaction. Anyone may call it. */
const FORWARDER = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
/** Remembers which messages were used. */
const TRANSMITTER = "CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY";

const TIMEOUT_MS = 10_000;
const LIFETIME_SECONDS = 60;
/** In stroops. A transfer costs about 42,000. */
const MOST_FEE = 5_000_000;

interface Attested {
  message: Buffer;
  attestation: Buffer;
}
export interface Prepared {
  hash: string;
  xdr: string;
  /** Past this time in seconds the network no longer takes it. */
  expiresAt: number;
}

/** Everything outside this service that a transfer needs. */
export interface Rails {
  /** Throws while Circle does not answer. */
  check(): Promise<void>;
  /** Undefined until Circle has signed. `isSeen` says whether it knows the transaction at all. */
  attested(burn: string): Promise<{ isSeen: boolean; signed: Attested | undefined }>;
  isUsed(nonce: Buffer): Promise<boolean>;
  /** Tries the transfer without sending it, and signs it. */
  prepare(transfer: Attested): Promise<Prepared>;
  send(xdr: string): Promise<void>;
  outcome(hash: string): Promise<"applied" | "failed" | "missing">;
}

export interface Transfer {
  nonce: Buffer;
  /** The Stellar address it is for. */
  to: string;
  /** What arrives, in units of 0.000001 USDC. */
  amount: bigint;
}

/** Circle's format, version 2: a header of 148 bytes, 228 bytes about the transfer, then what the sender added. */
export function readTransfer(message: Buffer): Transfer {
  const number = (at: number) => message.readUInt32BE(at);
  const word = (at: number) => message.subarray(at, at + 32);
  const units = (at: number) => BigInt(`0x${word(at).toString("hex")}`);
  if (message.length < 408 || number(0) !== 1 || number(148) !== 1) throw new Error("not a transfer of USDC");
  if (number(4) !== BASE || number(8) !== STELLAR) throw new Error("not from Base to Stellar");
  const forwarder = Buffer.from(StrKey.decodeContract(FORWARDER));
  if (!word(108).equals(forwarder) || !word(184).equals(forwarder)) throw new Error("not for the forwarder");
  const hook = message.subarray(376);
  const to = hook.subarray(32).toString("ascii");
  const isPlain = hook.subarray(0, 28).every((byte) => byte === 0) && hook.readUInt32BE(28) === to.length;
  if (!isPlain || !StrKey.isValidEd25519PublicKey(to)) throw new Error("names no Stellar address");
  return { nonce: word(12), to, amount: units(216) - units(312) };
}

const hex = z.string().regex(/^0x([0-9a-f]{2})+$/i);
const answerShape = z.object({
  messages: z.array(
    z.object({ status: z.string(), message: z.string().nullish(), attestation: z.string().nullish() }),
  ),
});
const bytesOf = (text: string) => Buffer.from(text.slice(2), "hex");

export function circleRails(key: Keypair, { passphrase }: Network): Rails {
  const server = new rpc.Server(RPC, { timeout: TIMEOUT_MS });
  const builder = async (operation: xdr.Operation) =>
    new TransactionBuilder(await server.getAccount(key.publicKey()), {
      fee: "10000",
      networkPassphrase: passphrase,
    })
      .addOperation(operation)
      .setTimeout(LIFETIME_SECONDS)
      .build();
  const ask = (path: string) => fetch(`${CIRCLE}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });

  return {
    async check() {
      const answer = await ask(`/v2/burn/USDC/fees/${BASE}/${STELLAR}`);
      if (!answer.ok) throw new Error(`Circle answered ${answer.status}.`);
    },
    async attested(burn) {
      const answer = await ask(`/v2/messages/${BASE}?transactionHash=${burn}`);
      if (answer.status === 404) return { isSeen: false, signed: undefined };
      if (!answer.ok) throw new Error(`Circle answered ${answer.status}.`);
      const [first] = answerShape.parse(await answer.json()).messages;
      const [message, attestation] = [first?.message, first?.attestation].map((text) => hex.safeParse(text));
      const isSigned = first?.status === "complete" && message?.success && attestation?.success;
      return {
        isSeen: first !== undefined,
        signed: isSigned
          ? { message: bytesOf(message.data), attestation: bytesOf(attestation.data) }
          : undefined,
      };
    },
    async isUsed(nonce) {
      const call = new Contract(TRANSMITTER).call("is_nonce_used", xdr.ScVal.scvBytes(nonce));
      const answer = await server.simulateTransaction(await builder(call));
      if (!rpc.Api.isSimulationSuccess(answer) || !answer.result)
        throw new Error("The contract did not answer.");
      return scValToNative(answer.result.retval) === true;
    },
    async prepare({ message, attestation }) {
      const call = new Contract(FORWARDER).call(
        "mint_and_forward",
        xdr.ScVal.scvBytes(message),
        xdr.ScVal.scvBytes(attestation),
      );
      const transaction = await server.prepareTransaction(await builder(call));
      if (Number(transaction.fee) > MOST_FEE) throw new Error(`The network asks ${transaction.fee} stroops.`);
      transaction.sign(key);
      return {
        hash: hashOf(transaction),
        xdr: transaction.toXDR(),
        expiresAt: Number("timeBounds" in transaction ? transaction.timeBounds?.maxTime : 0),
      };
    },
    async send(signed) {
      const { status } = await server.sendTransaction(TransactionBuilder.fromXDR(signed, passphrase));
      if (status === "ERROR") throw new Error("The network refused the transfer.");
    },
    async outcome(hash) {
      const { status } = await server.getTransaction(hash);
      if (status === rpc.Api.GetTransactionStatus.NOT_FOUND) return "missing";
      return status === rpc.Api.GetTransactionStatus.SUCCESS ? "applied" : "failed";
    },
  };
}
