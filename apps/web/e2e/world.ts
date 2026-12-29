import type { AddressStatus, Invoice, Terms } from "@bowrn/sdk";
import type { Page, Route } from "@playwright/test";
import { Keypair } from "@stellar/stellar-sdk";

/** The person using the wallet, with a throwaway key. */
const key = Keypair.random();
export const address = key.publicKey();
export const savedKey = key.secret();
export const shop = Keypair.random().publicKey();
const USDC = { asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };

const TERMS: Terms = {
  fee: "0.2500000",
  xlmReceived: "1.6000000",
  maxLeftUsdc: "0.2500000",
  maxLeftXlm: "1.0000000",
  idleSeconds: 30 * 86_400,
  graceSeconds: 86_400,
};
type Kind = AddressStatus["events"][number]["kind"];
const hashOf = (kind: Kind) => kind.length.toString(16).padStart(64, "0");
const event = (kind: Kind, at: string) => ({ id: kind, kind, at, hash: hashOf(kind) });
const opened = event("address.opened", "2026-12-26T09:40:00.000Z");
const dates = { depositBefore: "2027-01-25T09:40:00.000Z", closesAfter: "2027-01-26T09:40:00.000Z" };
const empty = { address, usdc: "0.0000000", xlm: "0.0000000" };

export const STATES = {
  waiting: { ...empty, state: "waiting", ...dates, events: [opened] },
  partial: { ...empty, state: "waiting", usdc: "0.1000000", ...dates, events: [opened] },
  active: {
    address,
    state: "active",
    usdc: "19.7500000",
    xlm: "1.6000000",
    events: [opened, event("address.activated", "2026-12-26T09:41:00.000Z")],
  },
  frozen: {
    ...empty,
    state: "frozen",
    closesAfter: dates.closesAfter,
    events: [opened, event("address.frozen", "2027-01-25T09:41:00.000Z")],
  },
  closed: {
    ...empty,
    state: "closed",
    events: [opened, event("address.closed", "2027-01-26T09:45:00.000Z")],
  },
} satisfies Record<string, AddressStatus>;

/** An address for one payment of 25 USDC to the person using the wallet. */
const request = () => ({
  address: Keypair.random().publicKey(),
  payee: address,
  amount: "25.0000000",
  received: "0.0000000",
  number: 0,
  createdAt: "2026-12-29T09:40:00.000Z",
  dueAt: "2027-01-05T09:40:00.000Z",
});
export const REQUESTS = {
  open: { ...request(), state: "open" },
  part: { ...request(), received: "24.0000000", state: "open" },
  paid: { ...request(), received: "25.0000000", state: "paid", hash: "d".repeat(64) },
  taken: { ...request(), received: "24.0000000", state: "taken" },
  closed: { ...request(), state: "closed" },
} satisfies Record<string, Invoice>;

const account = (id: string, usdc: string, xlm = "1.6000000") => ({
  id,
  account_id: id,
  sequence: "1",
  subentry_count: 1,
  num_sponsoring: 0,
  num_sponsored: 0,
  data_attr: {},
  data: {},
  balances: [
    {
      asset_type: "native",
      balance: xlm,
      buying_liabilities: "0.0000000",
      selling_liabilities: "0.0000000",
    },
    {
      asset_type: "credit_alphanum4",
      ...USDC,
      balance: usdc,
      limit: "900000000000.0000000",
      buying_liabilities: "0.0000000",
      selling_liabilities: "0.0000000",
      is_authorized: true,
    },
  ],
});
const transfer = (id: string, at: string, from: string, to: string, amount: string, inner?: string) => ({
  id,
  type: "payment",
  transaction_hash: id.padStart(64, "a"),
  transaction: inner ? { inner_transaction: { hash: inner } } : {},
  created_at: at,
  from,
  to,
  amount,
  ...USDC,
});

export interface World {
  /** What the service answers for the address. Null: not opened. "down": no connection. "silent": still waiting. */
  status: AddressStatus | null | "down" | "silent";
  openings: "accepting" | "full" | "paused";
  /** How the service refuses a new address, and for how many seconds. */
  refusal: { code: string; retryAfter?: number };
  /** Whether Stellar answers with the payments of an address. */
  history: "there" | "down";
  /** XLM the address holds on Stellar. */
  xlm?: string;
  /** Set while Stellar does not answer at all. */
  stellar?: "down";
  /** An address that answers a payment without a memo with a refusal. */
  needsMemo?: boolean;
  /** How long Stellar takes to describe the receiver, in milliseconds. */
  delay?: number;
  /** Who sent the first deposit. The shop, if nothing else is said. */
  paidFrom?: string;
  /** What happens to a payment that is sent. */
  payment: "applied" | "lost";
  /** Whether the service can finish a transfer from Base, and how far it says one is. */
  isBridgeReady: boolean;
  arrival: { state: string; amount?: string; hash?: string } | "down";
  /** Every transfer the service was told about. */
  arrivals: unknown[];
  /** What the person has asked for, newest first. */
  requests: Invoice[];
  /** Every payment that reached Stellar. */
  sent: string[];
}

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, json: body });

/** Stands in for the bowrn service and for Stellar. Nothing leaves this computer. */
export async function createWorld(page: Page, given: Partial<World> = {}, isSignedIn = true): Promise<World> {
  const world: World = {
    status: STATES.active,
    openings: "accepting",
    refusal: { code: "capacity_full" },
    history: "there",
    payment: "applied",
    sent: [],
    requests: [],
    isBridgeReady: true,
    arrival: { state: "leaving" },
    arrivals: [],
    ...given,
  };
  if (isSignedIn) {
    await page.addInitScript((secret) => {
      if (!sessionStorage.getItem("seeded")) localStorage.setItem("bowrn.testnet-key", secret);
      sessionStorage.setItem("seeded", "yes");
    }, key.secret());
  }
  await page.route("**/api/v1/**", (route) => answerService(route, world));
  await page.route("**/api/readyz", (route) => json(route, { ready: true }));
  await page.route("https://horizon-testnet.stellar.org/**", (route) => answerStellar(route, world));
  return world;
}

function answerService(route: Route, world: World) {
  const path = new URL(route.request().url()).pathname.replace("/api/v1/", "");
  const answers: Record<string, () => unknown> = {
    status: () => json(route, { openings: world.openings, reserves: { covered: 7, active: 29, closed: 0 } }),
    terms: () => json(route, TERMS),
    offers: () => json(route, world.refusal, 503),
    "test-payments": () => json(route, world.refusal, 503),
    bridge: () => json(route, { ready: world.isBridgeReady }),
    arrivals: () => {
      if (world.arrival === "down") return route.abort();
      world.arrivals.push(route.request().postDataJSON());
      return json(route, world.arrival);
    },
  };
  const answer = answers[path];
  if (answer) return answer();
  if (path === "invoices/offers") return json(route, world.refusal, 503);
  if (path.startsWith("payees/"))
    return json(route, { invoices: world.requests, next: world.requests.length });
  if (path.startsWith("invoices/")) {
    const asked = world.requests.find((one) => path.endsWith(one.address));
    return asked ? json(route, asked) : json(route, { code: "not_found" }, 404);
  }
  if (world.status === "down") return route.abort();
  if (world.status === "silent") return undefined;
  return world.status ? json(route, world.status) : json(route, { code: "not_found" }, 404);
}

function answerStellar(route: Route, world: World) {
  const request = route.request();
  const path = new URL(request.url()).pathname;
  if (world.stellar === "down") return route.abort();
  if (path === "/fee_stats") return json(route, { fee_charged: { p80: "100" } });
  if (path === "/ledgers")
    return json(route, { _embedded: { records: [{ sequence: 9, closed_at: new Date().toISOString() }] } });
  if (path === `/accounts/${address}/payments` && world.history === "down") return route.abort();
  if (path === `/accounts/${address}/payments`)
    return json(route, { _embedded: { records: paymentsOf(world) } });
  if (path === `/accounts/${address}`) return json(route, account(address, "19.7500000", world.xlm));
  if (path === `/accounts/${shop}`) {
    const answer = {
      ...account(shop, "0.0000000"),
      data_attr: world.needsMemo ? { "config.memo_required": "MQ==" } : {},
    };
    return new Promise((resolve) => setTimeout(resolve, world.delay ?? 0)).then(() => json(route, answer));
  }
  if (request.method() === "POST") {
    if (world.payment === "lost") return route.abort();
    world.sent.push(request.postData() ?? "");
    return json(route, { successful: true, hash: "0" });
  }
  return json(route, { status: 404 }, 404);
}

function paymentsOf({ status, paidFrom = shop }: World) {
  if (status === null || typeof status === "string" || status.state !== "active") return [];
  const sponsor = "GBNARFJKH5YXYDRLHFNWK64CTC7MGBENSFXYZX6A6OBXVEDF7ULBQZQP";
  return [
    transfer("2", "2026-12-26T09:41:00.000Z", address, sponsor, "0.2500000", hashOf("address.activated")),
    transfer("1", "2026-12-26T09:40:55.000Z", paidFrom, address, "20.0000000"),
  ];
}
