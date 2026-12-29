import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fromUnits, hashOf, TESTNET } from "@bowrn/sdk/protocol";
import { FeeBumpTransaction, type Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import type { FakeLedger } from "../../../../packages/sdk/test/support/ledger.ts";
import type { SendKind } from "../../src/store.ts";

/** What happens to one submission. `before`: a 504 and it never lands. `after`: a 504, but it lands. */
export type Fate = "normal" | "before" | "after";
type Moment = "arrived" | "applied" | "answered";

/** The part of Horizon the service uses, over real HTTP, on top of the fake ledger. */
export class FakeHorizon {
  calls = 0;
  /** Answers everything with 503. */
  down = false;
  /** Hides accounts and transactions, like a server that is behind. */
  hidden = new Set<string>();
  /** Price of one XLM in USDC. Undefined when nobody sells. */
  price: string | undefined = "0.1185000";
  fate: (kind: SendKind, transaction: Transaction) => Fate = () => "normal";
  /** Called around each submission, so a test can kill the service at that moment. */
  onSubmit: (kind: SendKind, moment: Moment) => void = () => undefined;
  readonly #ledger: FakeLedger;
  readonly #server = createServer((request, response) => void this.#answer(request, response));

  constructor(ledger: FakeLedger) {
    this.#ledger = ledger;
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }
  async stop() {
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  async #answer(request: IncomingMessage, response: ServerResponse) {
    this.calls++;
    const { sequence } = await this.#ledger.latest();
    response.setHeader("latest-ledger", sequence);
    response.setHeader("content-type", "application/json");
    const reply = (status: number, body: unknown) => response.writeHead(status).end(JSON.stringify(body));
    if (this.down) return reply(503, { status: 503 });
    if (request.method === "POST") return this.#submit(request, reply);
    const url = new URL(request.url ?? "/", "http://horizon");
    const body = await this.#read(url);
    return body === undefined ? reply(404, { status: 404 }) : reply(200, body);
  }

  async #read({ pathname, searchParams }: URL): Promise<unknown> {
    const [, collection, id = "", detail] = pathname.split("/");
    if (collection === "ledgers") {
      const { sequence, closedAt } = await this.#ledger.latest();
      return page([{ sequence, closed_at: new Date(closedAt * 1000).toISOString() }]);
    }
    if (collection === "fee_stats") return { fee_charged: { p80: "1000" } };
    if (collection === "order_book")
      return { asks: this.price ? [{ price: this.price, amount: "100" }] : [] };
    if (collection === "accounts" && id) return this.#account(id);
    if (collection === "accounts") {
      const sponsored = this.#ledger.coveredBy(searchParams.get("sponsor") ?? "").sort();
      const after = searchParams.get("cursor") ?? "";
      const wanted = sponsored
        .filter((address) => address > after)
        .slice(0, Number(searchParams.get("limit")));
      const records = await Promise.all(wanted.map((address) => this.#account(address)));
      return page(records.filter((record) => record !== undefined));
    }
    if (detail === "effects") {
      const amount = fromUnits(this.#ledger.merged.get(id) ?? 0n);
      const credit = { type: "account_credited", asset_type: "native", amount };
      return page([{ ...credit, account: this.#ledger.mergedInto.get(id) }]);
    }
    return this.hidden.has(id) ? undefined : this.#ledger.transaction(id);
  }

  async #account(address: string) {
    const account = this.hidden.has(address) ? undefined : await this.#ledger.account(address);
    if (!account) return undefined;
    const { usdc } = account;
    return {
      // Horizon's client renames a field to `<name>_attr` when there is a link with the same name.
      _links: { data: { href: "http://horizon/data" } },
      id: address,
      account_id: address,
      paging_token: address,
      sequence: account.sequence,
      subentry_count: account.otherEntries + (usdc ? 1 : 0),
      num_sponsoring: 0,
      num_sponsored: account.sponsoredEntries,
      data: account.memoRequired ? { "config.memo_required": "MQ==" } : {},
      balances: [
        ...(usdc
          ? [
              {
                asset_type: "credit_alphanum4",
                asset_code: TESTNET.usdc.code,
                asset_issuer: TESTNET.usdc.issuer,
                balance: fromUnits(usdc.balance),
                limit: fromUnits(usdc.limit),
                selling_liabilities: "0.0000000",
                buying_liabilities: "0.0000000",
                is_authorized: usdc.authorized,
              },
            ]
          : []),
        { asset_type: "native", balance: fromUnits(account.xlm), selling_liabilities: "0.0000000" },
      ],
    };
  }

  async #submit(request: IncomingMessage, reply: (status: number, body: unknown) => void) {
    const chunks: Buffer[] = [];
    for await (const chunk of request as AsyncIterable<Buffer>) chunks.push(chunk);
    const xdr = new URLSearchParams(Buffer.concat(chunks).toString()).get("tx") ?? "";
    const outer = TransactionBuilder.fromXDR(xdr, TESTNET.passphrase);
    const inner = outer instanceof FeeBumpTransaction ? outer.innerTransaction : outer;
    const kind = kindOf(inner);
    const fate = this.fate(kind, inner);
    this.onSubmit(kind, "arrived");
    if (fate === "before") return reply(504, { status: 504 });
    const result = await this.#ledger.submit(outer);
    this.onSubmit(kind, "applied");
    if (fate === "after") return reply(504, { status: 504 });
    if (result.outcome === "applied") reply(200, { hash: hashOf(inner), successful: true });
    else
      reply(400, { status: 400, extras: { result_codes: codesOf("codes" in result ? result.codes : []) } });
    this.onSubmit(kind, "answered");
  }
}

const codesOf = ([transaction, ...operations]: string[]) => ({ transaction, operations });
const page = (records: unknown[]) => ({
  _links: { self: { href: "" }, next: { href: "" }, prev: { href: "" } },
  _embedded: { records },
});

function kindOf(transaction: Transaction): SendKind {
  const types = transaction.operations.map(({ type }) => type);
  if (types.includes("createAccount")) return "open";
  if (types.includes("accountMerge"))
    return types.includes("payment") ? "close" : types.includes("changeTrust") ? "expire" : "bury";
  if (types.join() === "payment,changeTrust") return "settle";
  if (types.includes("createClaimableBalance")) return "refund";
  if (types.includes("revokeAccountSponsorship"))
    return types.filter((type) => type === "payment").length === 2 ? "repay" : "handover";
  if (types.includes("bumpSequence")) return "restore";
  return types.includes("changeTrust") ? "freeze" : "topup";
}
