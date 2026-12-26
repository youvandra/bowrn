import { createHmac, randomBytes } from "node:crypto";
import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { BowrnError } from "@bowrn/sdk/protocol";
import { jwtVerify } from "jose";
import { z } from "zod";
import type { Config, SignIn } from "./config.ts";
import { Limiter } from "./limiter.ts";
import type { Store } from "./store.ts";

/** New transfers from another chain, for one network address. */
const ARRIVALS_PER_HOUR = 20;

/** Who asks for an address. */
export interface Caller {
  /** Missing where nobody signs in. */
  userId: string | undefined;
  /** Stands for the network address, which itself is never saved. */
  origin: string;
  mayOpen: boolean;
}

interface User {
  id: string;
  /** Stellar wallets the user holds at Privy. */
  addresses: string[];
  emails: string[];
}

const linkedAccounts = z.array(
  z.object({ type: z.string(), address: z.string().optional(), chain_type: z.string().optional() }),
);

/** Decides who may use which address, and how often. */
export class Access {
  readonly #config: Config;
  readonly #store: Store;
  readonly #limiter = new Limiter();
  readonly #salt: string;

  constructor(config: Config, store: Store) {
    this.#config = config;
    this.#store = store;
    this.#salt = store.meta("originSalt") ?? randomBytes(32).toString("hex");
    store.setMeta("originSalt", this.#salt);
  }

  countRequest(request: IncomingMessage) {
    const { requestsPerMinute } = this.#config.limits;
    this.#take(`request:${this.#originOf(request)}`, requestsPerMinute, 60);
  }
  countOffer({ userId, origin }: Caller) {
    const { offersPerHour } = this.#config.limits;
    if (userId) this.#take(`offer:${userId}`, offersPerHour, 3_600);
    // People behind one network address share it, so together they get twice as many.
    this.#take(`offer:${origin}`, offersPerHour * 2, 3_600);
  }
  countTestPayment({ origin }: Caller) {
    const { testPaymentsPerDay, testPaymentsTotal } = this.#config.limits;
    this.#take(`test:${origin}`, testPaymentsPerDay, 86_400);
    this.#take("test", testPaymentsTotal, 86_400);
  }

  countArrival({ origin }: Caller) {
    this.#take(`arrival:${origin}`, ARRIVALS_PER_HOUR, 3_600);
  }

  /** Throws unless this caller may use this address. */
  async admit(request: IncomingMessage, address: string): Promise<Caller> {
    const origin = this.#originOf(request);
    const { signIn } = this.#config;
    // Without a sign-in the signatures on an opening are the proof, and everything else about an address is public.
    if (!signIn) return { userId: undefined, origin, mayOpen: true };
    const user = await readUser(request.headers, signIn);
    if (!user.addresses.includes(address)) throw new BowrnError("not_allowed");
    const mayOpen = signIn.openTo === "everyone" || user.emails.some((email) => this.#store.isInvited(email));
    return { userId: user.id, origin, mayOpen };
  }

  #take(key: string, limit: number, seconds: number) {
    const nextAt = this.#limiter.take(key, limit, seconds);
    if (nextAt !== undefined) throw new BowrnError("rate_limited", { retryAt: new Date(nextAt * 1000) });
  }

  #originOf(request: IncomingMessage): string {
    const network = networkOf(clientOf(request, this.#config.isBehindProxy));
    return createHmac("sha256", this.#salt).update(network).digest("hex").slice(0, 32);
  }
}

/** Privy's two tokens: the first shows a live session, the second lists what belongs to the user. */
async function readUser(headers: IncomingHttpHeaders, { appId, key }: SignIn): Promise<User> {
  const session = headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? "";
  const identity = String(headers["privy-id-token"] ?? "");
  try {
    const [who, what] = await Promise.all(
      [session, identity].map((token) =>
        jwtVerify(token, key, {
          algorithms: ["ES256"],
          issuer: "privy.io",
          audience: appId,
          requiredClaims: ["sub", "exp"],
          clockTolerance: 5,
        }),
      ),
    );
    const id = who?.payload.sub;
    if (!id || id !== what?.payload.sub) throw new Error("The tokens belong to different users.");
    const accounts = linkedAccounts.parse(JSON.parse(String(what.payload.linked_accounts)));
    const addressesOf = (wanted: (account: (typeof accounts)[number]) => boolean) =>
      accounts.filter(wanted).flatMap(({ address }) => address ?? []);
    return {
      id,
      addresses: addressesOf(({ type, chain_type }) => type === "wallet" && chain_type === "stellar"),
      emails: addressesOf(({ type }) => type === "email"),
    };
  } catch (cause) {
    throw new BowrnError("signed_out", { cause });
  }
}

/** A proxy adds the address it saw at the end. Everything before that was written by the caller. */
function clientOf({ headers, socket }: IncomingMessage, isBehindProxy: boolean): string {
  const last =
    String(headers["x-forwarded-for"] ?? "")
      .split(",")
      .at(-1)
      ?.trim() ?? "";
  return isBehindProxy && isIP(last) ? last : (socket.remoteAddress ?? "");
}

/** One home has one IPv4 address, or a whole /64 of IPv6 addresses. */
export function networkOf(ip: string): string {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mapped || isIP(ip) !== 6) return mapped ?? ip;
  const [start = "", end] = (ip.split("%")[0] ?? "").toLowerCase().split("::");
  const [head, tail] = [start, end ?? ""].map((half) => half.split(":").filter(Boolean)) as [
    string[],
    string[],
  ];
  const zeros = end === undefined ? 0 : Math.max(0, 8 - head.length - tail.length);
  const groups = [...head, ...Array<string>(zeros).fill("0"), ...tail];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}
