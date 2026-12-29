import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { BowrnError, type BowrnErrorCode } from "@bowrn/sdk/protocol";
import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { Access } from "./access.ts";
import type { Bridge } from "./bridge.ts";
import type { Config } from "./config.ts";
import type { Desk } from "./desk.ts";
import type { Faucet } from "./faucet.ts";
import { type Log, reasonOf } from "./log.ts";

const MAX_BODY = 16_384;
const address = z.string().refine((text) => StrKey.isValidEd25519PublicKey(text), "not a Stellar address");
const offerBody = z.object({ address, kind: z.enum(["open", "restore"]), permitVersion: z.number().int() });
const acceptBody = z.object({
  address,
  offerId: z.uuid(),
  signatures: z.array(z.string().max(100)).max(20),
});
const MONTH = 30 * 86_400;
const invoiceOfferBody = z.object({
  payee: address,
  address,
  number: z.number().int().min(0).max(1_000_000),
  amount: z.string().max(30),
  payWithinSeconds: z.number().int().min(1).max(MONTH),
  version: z.number().int(),
});
const invoiceBody = acceptBody.extend({ approval: z.string().max(100) });
const arrivalBody = z.object({
  address,
  /** The transaction on the other chain. */
  hash: z
    .string()
    .regex(/^0x[0-9a-f]{64}$/i)
    .toLowerCase(),
});
const testPaymentBody = z.object({ address });

/** HTTP status for each error a route can answer with. Anything else is 500. */
const STATUS: Partial<Record<BowrnErrorCode, number>> = {
  bad_signature: 400,
  signed_out: 401,
  not_invited: 403,
  sdk_outdated: 400,
  not_allowed: 403,
  not_found: 404,
  address_exists: 409,
  stale_offer: 409,
  destination_missing: 409,
  destination_no_usdc: 409,
  rate_limited: 429,
  busy: 503,
  bad_amount: 400,
  not_active: 409,
  invoice_over: 409,
  too_many_invoices: 409,
  capacity_full: 503,
  paused: 503,
  stellar_unavailable: 503,
  unavailable: 503,
};

class BadRequest extends Error {}

interface Parts {
  config: Config;
  access: Access;
  desk: Desk;
  faucet: Faucet | undefined;
  bridge: Bridge | undefined;
  log: Log;
}

interface Input {
  request: IncomingMessage;
  body: unknown;
  /** The last part of the path. */
  last: string;
}
type Handler = (parts: Parts, input: Input) => Promise<unknown> | unknown;

const ROUTES: Record<string, Handler> = {
  "GET /healthz": () => ({ alive: true }),
  "GET /readyz": ({ desk }) => {
    desk.requireReady();
    return { ready: true };
  },
  "GET /v1/status": ({ config, desk }) => ({
    network: config.networkName,
    openings: desk.availability(),
    reserves: desk.reserves(),
    sponsor: config.sponsor.publicKey(),
  }),
  "GET /v1/terms": ({ config }) => config.terms,
  "POST /v1/offers": async ({ access, desk }, { request, body }) => {
    const { address, kind, permitVersion } = parse(offerBody, body);
    const caller = await access.admit(request, address);
    // Asking again from the line is still the same request.
    if (!desk.isInLine(address)) access.countOffer(caller);
    return desk.offer(address, kind, permitVersion, caller);
  },
  "POST /v1/addresses": async ({ access, desk }, { request, body }) => {
    const { address, offerId, signatures } = parse(acceptBody, body);
    return desk.accept(offerId, address, signatures, await access.admit(request, address));
  },
  "GET /v1/addresses/:address": async ({ access, desk }, { request, last }) => {
    const wanted = parse(address, last);
    await access.admit(request, wanted);
    return desk.status(wanted);
  },
  "POST /v1/invoices/offers": async ({ access, desk }, { request, body }) => {
    const wish = parse(invoiceOfferBody, body);
    const caller = await access.admit(request, wish.payee);
    if (!desk.isInLine(wish.address)) access.countOffer(caller);
    return desk.offerInvoice(wish);
  },
  "POST /v1/invoices": ({ access, desk }, { request, body }) => {
    const { address, offerId, signatures, approval } = parse(invoiceBody, body);
    return desk.acceptInvoice(offerId, address, signatures, approval, (payee) =>
      access.admit(request, payee),
    );
  },
  // Whoever pays has no sign-in. Everything in the answer is public on Stellar.
  "GET /v1/invoices/:address": ({ desk }, { last }) => desk.invoice(parse(address, last)),
  "GET /v1/payees/:address": async ({ access, desk }, { request, last }) => {
    const payee = parse(address, last);
    await access.admit(request, payee);
    return desk.invoicesOf(payee);
  },
  "POST /v1/test-payments": async ({ access, desk, faucet }, { request, body }) => {
    if (!faucet) throw new BowrnError("not_allowed", { detail: "no test money here" });
    const { address } = parse(testPaymentBody, body);
    const caller = await access.admit(request, address);
    desk.requireKnown(address);
    const amount = desk.testAmount(address);
    access.countTestPayment(caller);
    return faucet.send(address, amount);
  },
  "GET /v1/bridge": async ({ bridge }) => ({ ready: (await bridge?.isReady()) ?? false }),
  "POST /v1/arrivals": async ({ access, desk, bridge }, { request, body }) => {
    if (!bridge) throw new BowrnError("not_allowed", { detail: "no transfers from another chain here" });
    const { address, hash } = parse(arrivalBody, body);
    const caller = await access.admit(request, address);
    desk.requireKnown(address);
    // The page repeats this until the money is there. Only a new transfer counts.
    if (!bridge.isKnown(hash)) access.countArrival(caller);
    return bridge.follow(hash, address);
  },
};

export function createApi(parts: Parts): Server {
  const server = createServer((request, response) => void answer(parts, request, response));
  server.requestTimeout = 10_000;
  server.headersTimeout = 5_000;
  return server;
}

async function answer(parts: Parts, request: IncomingMessage, response: ServerResponse) {
  const id = crypto.randomUUID();
  allowOrigin(response, parts.config.webOrigin);
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("x-request-id", id);
  if (request.method === "OPTIONS") return response.writeHead(204).end();

  const path = (request.url ?? "/").split("?")[0] ?? "/";
  const last = path.split("/").at(-1) ?? "";
  const name = `${request.method} ${path.replace(/^(\/v1\/(?:addresses|payees|invoices))\/(?!offers$)[^/]+$/, "$1/:address")}`;
  const handler = Object.hasOwn(ROUTES, name) ? ROUTES[name] : undefined;
  if (!handler) return reply(response, 404, { code: "no_route", message: "There is nothing here." });
  try {
    // A monitor has to get through whatever else happens.
    if (path.startsWith("/v1/")) parts.access.countRequest(request);
    const body = request.method === "POST" ? await readBody(request) : undefined;
    reply(response, 200, await handler(parts, { request, body, last }));
  } catch (error) {
    const { status, code, message, retryAfter } = describe(error);
    if (retryAfter !== undefined) response.setHeader("retry-after", retryAfter);
    // Only the route is logged: the path of a status request contains an address.
    if (status >= 500) parts.log("request.failed", { id, route: name, code, reason: reasonOf(error) });
    reply(response, name === "GET /readyz" ? 503 : status, {
      code,
      message,
      requestId: id,
      retryAfter,
    });
  }
}

interface Refusal {
  status: number;
  code: string;
  message: string;
  /** Seconds until the same request can work. Seconds, because the caller's clock may be wrong. */
  retryAfter?: number | undefined;
}

function describe(error: unknown): Refusal {
  if (error instanceof BadRequest) return { status: 400, code: "bad_request", message: error.message };
  if (error instanceof BowrnError) {
    const { code, message, retryAt } = error;
    const retryAfter = retryAt && Math.max(Math.ceil((retryAt.getTime() - Date.now()) / 1000), 1);
    return { status: STATUS[code] ?? 500, code, message, retryAfter };
  }
  return { status: 500, code: "internal", message: "Something went wrong here. Try again." };
}

function parse<T extends z.ZodType>(shape: T, value: unknown): z.infer<T> {
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new BadRequest(z.prettifyError(parsed.error));
  return parsed.data;
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest("The request is too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BadRequest("The body is not JSON.");
  }
}

function allowOrigin(response: ServerResponse, origin: string | undefined) {
  if (!origin) return;
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("access-control-allow-headers", "content-type, authorization, privy-id-token");
  response.setHeader("access-control-max-age", "600");
  response.setHeader("vary", "origin");
}

function reply(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
}
