import { createHash } from "node:crypto";
import { chmodSync, existsSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { AddressStatus, InvoicePermit, Offer, Permit } from "@bowrn/sdk/protocol";

/** `opening` has been sent and nobody knows yet. The last three are final and keep no permits. */
type LoanState = "opening" | "waiting" | "frozen" | "active" | "closed" | "not_opened" | "replaced";

/** What a loan needs to know about its opening. An invoice is a loan too: we cover its reserve and get it back. */
export type Agreed = Pick<Offer, "id" | "base" | "notBefore" | "terms"> & { kind: Offer["kind"] | "invoice" };

/** One opening of one address, with the terms and permits its owner signed. */
export interface Loan {
  id: number;
  address: string;
  offerId: string;
  kind: Agreed["kind"];
  base: string;
  notBefore: number;
  terms: Offer["terms"];
  state: LoanState;
  createdAt: number;
  frozenAt: number | undefined;
  /** We added USDC so the address can close. What it holds is ours, not a deposit. */
  toppedUp: boolean;
  /** Repay permits the network used up without paying. */
  burned: number;
  /** An operator allowed the use of the last permits after two were burned. */
  allowed: boolean;
  /** Nothing is sent before this time. */
  retryAt: number;
  attempts: number;
  /** XLM the closing took above the agreed limit, still to be given back. */
  refund: string | undefined;
  /** The sign-in it was opened with. */
  userId: string | undefined;
  /** Hash of the network address it was asked from. Erased after a day. */
  origin: string | undefined;
}

export interface SavedPermit {
  position: number;
  kind: Permit["kind"] | InvoicePermit["kind"];
  number: string;
  xdr: string;
}

export type SendKind = Permit["kind"] | InvoicePermit["kind"] | "open" | "restore" | "topup" | "refund";

/** The address of a loan that waits for one payment. */
export interface Invoice {
  loanId: number;
  /** Who gets the money. */
  payee: string;
  amount: string;
  /** Which key of the payee it uses. */
  number: number;
  /** The most that was seen on it. */
  received: string;
  /** Since when it takes no more payments. */
  endedAt: number | undefined;
  /** The transaction that passed the whole amount on. */
  hash: string | undefined;
}

/** Something that was, or was about to be, sent to the network. Saved first, so it is never forgotten. */
export interface Send {
  id: number;
  loanId: number;
  kind: SendKind;
  position: number | undefined;
  xdr: string;
  hash: string;
  status: "pending" | "applied" | "failed" | "dead";
  createdAt: number;
}

/** USDC on its way from another chain. */
export interface Arrival {
  /** The transaction there. */
  burn: string;
  state: "open" | "arrived" | "refused";
  createdAt: number;
  /** Known once Circle has signed. */
  address: string | undefined;
  amount: string | undefined;
  /** The transaction on Stellar, saved before it is sent, and when it stops being valid. */
  minted: string | undefined;
  expiresAt: number | undefined;
  retryAt: number;
  attempts: number;
}

type EventKind = AddressStatus["events"][number]["kind"];
type Row = Record<string, SQLInputValue>;

/** Migrations only add. A release that is rolled back has to be able to read the newer database. */
const MIGRATIONS = [
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
   CREATE TABLE loans (
     id INTEGER PRIMARY KEY, address TEXT NOT NULL, offerId TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
     base TEXT NOT NULL, notBefore INTEGER NOT NULL, terms TEXT NOT NULL, state TEXT NOT NULL,
     createdAt INTEGER NOT NULL, frozenAt INTEGER, toppedUp INTEGER NOT NULL DEFAULT 0,
     burned INTEGER NOT NULL DEFAULT 0, allowed INTEGER NOT NULL DEFAULT 0,
     retryAt INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, refund TEXT) STRICT;
   CREATE UNIQUE INDEX one_covered ON loans(address) WHERE state IN ('waiting', 'frozen');
   CREATE UNIQUE INDEX one_opening ON loans(address) WHERE state = 'opening';
   CREATE INDEX loans_by_address ON loans(address, id);
   CREATE TABLE permits (
     loanId INTEGER NOT NULL REFERENCES loans(id), position INTEGER NOT NULL, kind TEXT NOT NULL,
     number TEXT NOT NULL, xdr TEXT NOT NULL, PRIMARY KEY (loanId, position)) STRICT;
   CREATE TABLE sends (
     id INTEGER PRIMARY KEY, loanId INTEGER NOT NULL REFERENCES loans(id), kind TEXT NOT NULL,
     position INTEGER, xdr TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
     createdAt INTEGER NOT NULL) STRICT;
   CREATE UNIQUE INDEX one_pending ON sends(loanId) WHERE status = 'pending';
   CREATE TABLE events (
     id TEXT PRIMARY KEY, address TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT NOT NULL, at TEXT NOT NULL) STRICT;
   CREATE INDEX events_by_address ON events(address);
   CREATE TABLE alarms (key TEXT PRIMARY KEY, message TEXT NOT NULL, since INTEGER NOT NULL) STRICT;`,
  `ALTER TABLE loans ADD COLUMN userId TEXT;
   ALTER TABLE loans ADD COLUMN origin TEXT;
   CREATE INDEX loans_by_user ON loans(userId);
   CREATE TABLE invites (email TEXT PRIMARY KEY, at INTEGER NOT NULL) STRICT;`,
  `CREATE TABLE arrivals (
     burn TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'open', createdAt INTEGER NOT NULL, address TEXT,
     amount TEXT, minted TEXT, expiresAt INTEGER, retryAt INTEGER NOT NULL DEFAULT 0,
     attempts INTEGER NOT NULL DEFAULT 0) STRICT;
   CREATE INDEX open_arrivals ON arrivals(createdAt) WHERE state = 'open';`,
  `CREATE TABLE invoices (
     loanId INTEGER PRIMARY KEY REFERENCES loans(id), payee TEXT NOT NULL, amount TEXT NOT NULL,
     number INTEGER NOT NULL, received TEXT NOT NULL DEFAULT '0.0000000', endedAt INTEGER, hash TEXT) STRICT;
   CREATE INDEX invoices_by_payee ON invoices(payee, loanId);`,
];

const readLoan = (row: Row): Loan => ({
  ...(row as unknown as Loan),
  terms: JSON.parse(String(row.terms)),
  frozenAt: (row.frozenAt as number | null) ?? undefined,
  refund: (row.refund as string | null) ?? undefined,
  userId: (row.userId as string | null) ?? undefined,
  origin: (row.origin as string | null) ?? undefined,
  toppedUp: row.toppedUp === 1,
  allowed: row.allowed === 1,
});
const readSend = (row: Row): Send => ({
  ...(row as unknown as Send),
  position: (row.position as number | null) ?? undefined,
});

const readArrival = (row: Row): Arrival => ({
  ...(row as unknown as Arrival),
  address: (row.address as string | null) ?? undefined,
  amount: (row.amount as string | null) ?? undefined,
  minted: (row.minted as string | null) ?? undefined,
  expiresAt: (row.expiresAt as number | null) ?? undefined,
});

const readInvoice = (row: Row): Invoice => ({
  ...(row as unknown as Invoice),
  endedAt: (row.endedAt as number | null) ?? undefined,
  hash: (row.hash as string | null) ?? undefined,
});

/** Invitations are kept as hashes, so the database lists nobody's email. */
const hashEmail = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");

const EXPECTED = ["network", "sponsor", "issuer"] as const;
export type Identity = Record<(typeof EXPECTED)[number], string>;

export class Store {
  readonly #db: DatabaseSync;

  private constructor(path: string) {
    this.#db = new DatabaseSync(path, { timeout: 5_000 });
    // FULL: a commit survives a power cut. The permits in it are the only way to get a reserve back.
    this.#db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  }

  /** Only `bowrnctl init` calls this. The service itself never starts from an empty database. */
  static create(path: string, identity: Identity): Store {
    if (existsSync(path)) throw new Error(`${path} exists already.`);
    const store = new Store(path);
    chmodSync(path, 0o600);
    store.#migrate();
    for (const key of EXPECTED) store.setMeta(key, identity[key]);
    return store;
  }

  static open(path: string, identity?: Identity): Store {
    if (!existsSync(path)) {
      throw new Error(`There is no database at ${path}. Restore the backup, or run "bowrnctl init" once.`);
    }
    const store = new Store(path);
    store.#migrate();
    for (const key of identity ? EXPECTED : []) {
      const saved = store.meta(key);
      if (saved !== identity?.[key]) throw new Error(`The database belongs to another ${key}: ${saved}.`);
    }
    return store;
  }

  #migrate() {
    const done = Number(this.#get("PRAGMA user_version")?.user_version);
    for (const [index, migration] of MIGRATIONS.entries()) {
      if (index < done) continue;
      this.atomically(() => this.#db.exec(`${migration} PRAGMA user_version = ${index + 1};`));
    }
  }

  close() {
    this.#db.close();
  }

  /** Everything in `job` is saved, or none of it. */
  atomically<T>(job: () => T): T {
    if (this.#db.isTransaction) return job();
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const result = job();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  meta(key: string): string | undefined {
    return this.#get("SELECT value FROM meta WHERE key = ?", key)?.value as string | undefined;
  }
  setMeta(key: string, value: string) {
    this.#run(
      "INSERT INTO meta VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
  }

  addLoan(
    offer: Agreed,
    address: string,
    permits: (Permit | InvoicePermit)[],
    caller: Pick<Loan, "userId" | "origin">,
    now: number,
  ): Loan {
    return this.atomically(() => {
      const { lastInsertRowid } = this.#run(
        `INSERT INTO loans (address, offerId, kind, base, notBefore, terms, state, createdAt, userId, origin)
         VALUES (?, ?, ?, ?, ?, ?, 'opening', ?, ?, ?)`,
        address,
        offer.id,
        offer.kind,
        offer.base,
        offer.notBefore,
        JSON.stringify(offer.terms),
        now,
        caller.userId ?? null,
        caller.origin ?? null,
      );
      const id = Number(lastInsertRowid);
      for (const [position, { kind, transaction }] of permits.entries()) {
        this.#run(
          "INSERT INTO permits VALUES (?, ?, ?, ?, ?)",
          id,
          position,
          kind,
          transaction.sequence,
          transaction.toXDR(),
        );
      }
      return this.loan(id);
    });
  }

  addInvoice(invoice: Pick<Invoice, "loanId" | "payee" | "amount" | "number">) {
    const { loanId, payee, amount, number } = invoice;
    const sql = "INSERT INTO invoices (loanId, payee, amount, number) VALUES (?, ?, ?, ?)";
    this.#run(sql, loanId, payee, amount, number);
  }
  invoice(loanId: number): Invoice {
    const row = this.#get("SELECT * FROM invoices WHERE loanId = ?", loanId);
    if (!row) throw new Error(`Loan ${loanId} is not an invoice.`);
    return readInvoice(row);
  }
  changeInvoice(loanId: number, values: Partial<Pick<Invoice, "received" | "endedAt" | "hash">>) {
    this.#update("invoices", "loanId", loanId, values);
  }
  /** The newest invoices of an address that opened, newest first. */
  invoicesOf(payee: string, most: number): { loan: Loan; invoice: Invoice }[] {
    return this.#all(
      `SELECT loanId FROM invoices JOIN loans ON loans.id = loanId
       WHERE payee = ? AND state NOT IN ('opening', 'not_opened') ORDER BY loanId DESC LIMIT ?`,
      payee,
      most,
    ).map(({ loanId }) => ({ loan: this.loan(Number(loanId)), invoice: this.invoice(Number(loanId)) }));
  }
  /** How many invoices of an address hold a reserve of ours, and the number of its next one. */
  invoiceCount(payee: string): { open: number; next: number } {
    const row = this.#get(
      `SELECT count(*) FILTER (WHERE state IN ('opening', 'waiting')) AS open, max(number) AS last
       FROM invoices JOIN loans ON loans.id = loanId WHERE payee = ? AND state <> 'not_opened'`,
      payee,
    );
    return { open: Number(row?.open), next: row?.last == null ? 0 : Number(row.last) + 1 };
  }

  loan(id: number): Loan {
    const row = this.#get("SELECT * FROM loans WHERE id = ?", id);
    if (!row) throw new Error(`There is no loan ${id}.`);
    return readLoan(row);
  }
  loanOfOffer(offerId: string): Loan | undefined {
    const row = this.#get("SELECT * FROM loans WHERE offerId = ?", offerId);
    return row && readLoan(row);
  }
  newestLoan(): number {
    return Number(this.#get("SELECT max(id) AS id FROM loans")?.id ?? 0);
  }
  /** What an address is now. An opening still on its way counts only when there is nothing older to show. */
  loanOf(address: string): Loan | undefined {
    const row = this.#get(
      `SELECT * FROM loans WHERE address = ? AND state NOT IN ('not_opened', 'replaced')
       ORDER BY state = 'opening', id DESC LIMIT 1`,
      address,
    );
    return row && readLoan(row);
  }
  isOpening(address: string): boolean {
    return this.#get("SELECT 1 FROM loans WHERE address = ? AND state = 'opening'", address) !== undefined;
  }
  /** Addresses whose reserve we cover now. */
  covered(): Loan[] {
    return this.#all("SELECT * FROM loans WHERE state IN ('waiting', 'frozen') ORDER BY id").map(readLoan);
  }
  owedRefunds(): Loan[] {
    return this.#all("SELECT * FROM loans WHERE refund IS NOT NULL ORDER BY id").map(readLoan);
  }

  /** Openings that hold a place now, and those that used one since a time. A restore uses no new place. */
  places(since: number): { open: number; recent: number } {
    const row = this.#get(
      `SELECT count(*) FILTER (WHERE state IN ('opening', 'waiting', 'frozen')) AS open,
              count(*) FILTER (WHERE kind <> 'restore' AND createdAt > ? AND state <> 'not_opened') AS recent
       FROM loans WHERE kind <> 'restore' OR state <> 'opening'`,
      since,
    );
    return { open: Number(row?.open), recent: Number(row?.recent) };
  }

  /** How many addresses we cover, how many hold their own reserve now, and how many closed and gave it back. */
  reserves(): { covered: number; active: number; closed: number } {
    const row = this.#get(
      `SELECT count(*) FILTER (WHERE state IN ('waiting', 'frozen')) AS covered,
              count(*) FILTER (WHERE state = 'active') AS active,
              count(*) FILTER (WHERE state = 'closed') AS closed
       FROM loans`,
    );
    return { covered: Number(row?.covered), active: Number(row?.active), closed: Number(row?.closed) };
  }

  /** Whether a user has opened an address other than this one. Each user has one, for good. */
  hasOtherAddress(userId: string, address: string): boolean {
    const sql = `SELECT 1 FROM loans
                 WHERE userId = ? AND address <> ? AND kind <> 'invoice' AND state <> 'not_opened'`;
    return this.#get(sql, userId, address) !== undefined;
  }
  /** When the last of `limit` openings from one network address was, newest first. Undefined when there were fewer. */
  openingBefore(origin: string, since: number, limit: number): number | undefined {
    const row = this.#get(
      `SELECT createdAt FROM loans
       WHERE origin = ? AND kind = 'open' AND createdAt > ? AND state <> 'not_opened'
       ORDER BY createdAt DESC LIMIT 1 OFFSET ?`,
      origin,
      since,
      limit - 1,
    );
    return row && Number(row.createdAt);
  }
  forgetOrigins(before: number) {
    this.#run("UPDATE loans SET origin = NULL WHERE origin IS NOT NULL AND createdAt <= ?", before);
  }

  invite(email: string, now: number) {
    this.#run("INSERT INTO invites VALUES (?, ?) ON CONFLICT(email) DO NOTHING", hashEmail(email), now);
  }
  /** Returns whether there was an invitation. */
  uninvite(email: string): boolean {
    return this.#run("DELETE FROM invites WHERE email = ?", hashEmail(email)).changes === 1;
  }
  isInvited(email: string): boolean {
    return this.#get("SELECT 1 FROM invites WHERE email = ?", hashEmail(email)) !== undefined;
  }
  invited(): number {
    return Number(this.#get("SELECT count(*) AS people FROM invites")?.people);
  }

  change(id: number, values: Partial<Omit<Loan, "id" | "terms">>) {
    this.#update("loans", "id", id, values);
  }

  addArrival(burn: string, now: number) {
    this.#run("INSERT INTO arrivals (burn, createdAt) VALUES (?, ?) ON CONFLICT(burn) DO NOTHING", burn, now);
  }
  arrival(burn: string): Arrival | undefined {
    const row = this.#get("SELECT * FROM arrivals WHERE burn = ?", burn);
    return row && readArrival(row);
  }
  openArrivals(): Arrival[] {
    return this.#all("SELECT * FROM arrivals WHERE state = 'open' ORDER BY createdAt").map(readArrival);
  }
  changeArrival(burn: string, values: Partial<Omit<Arrival, "burn">>) {
    this.#update("arrivals", "burn", burn, values);
  }
  forgetArrival(burn: string) {
    this.#run("DELETE FROM arrivals WHERE burn = ?", burn);
  }

  /** Ends a loan. Its permits have no more use, so they are deleted. */
  end(id: number, state: "active" | "closed" | "not_opened" | "replaced") {
    this.atomically(() => {
      this.change(id, { state });
      this.#run("DELETE FROM permits WHERE loanId = ?", id);
    });
  }

  permits(loanId: number): SavedPermit[] {
    return this.#all(
      "SELECT position, kind, number, xdr FROM permits WHERE loanId = ? ORDER BY position",
      loanId,
    ) as unknown as SavedPermit[];
  }

  addSend(send: Omit<Send, "id" | "status">): Send {
    const { lastInsertRowid } = this.#run(
      `INSERT INTO sends (loanId, kind, position, xdr, hash, status, createdAt)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)
       ON CONFLICT(hash) DO UPDATE SET status = 'pending', createdAt = excluded.createdAt`,
      send.loanId,
      send.kind,
      send.position ?? null,
      send.xdr,
      send.hash,
      send.createdAt,
    );
    const row = this.#get("SELECT * FROM sends WHERE hash = ?", send.hash);
    if (!row) throw new Error(`Send ${lastInsertRowid} was not saved.`);
    return readSend(row);
  }
  pendingSends(): Send[] {
    return this.#all("SELECT * FROM sends WHERE status = 'pending' ORDER BY id").map(readSend);
  }
  finishSend(id: number, status: "applied" | "failed" | "dead") {
    this.#run("UPDATE sends SET status = ? WHERE id = ?", status, id);
  }

  addEvent(address: string, kind: EventKind, hash: string) {
    this.#run(
      "INSERT INTO events VALUES (?, ?, ?, ?, ?)",
      crypto.randomUUID(),
      address,
      kind,
      hash,
      new Date().toISOString(),
    );
  }
  events(address: string): AddressStatus["events"] {
    return this.#all(
      "SELECT id, kind, hash, at FROM events WHERE address = ? ORDER BY rowid",
      address,
    ) as unknown as AddressStatus["events"];
  }

  /** Returns whether the alarm is new. */
  raise(key: string, message: string, now: number): boolean {
    return (
      this.#run("INSERT INTO alarms VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING", key, message, now)
        .changes === 1
    );
  }
  clear(key: string) {
    this.#run("DELETE FROM alarms WHERE key = ?", key);
  }
  alarms(): { key: string; message: string; since: number }[] {
    return this.#all("SELECT * FROM alarms ORDER BY since") as unknown as ReturnType<Store["alarms"]>;
  }

  /**
   * A complete copy in one file, taken while the service runs. A copy that is kept for long goes without the hashes of
   * network addresses, which are promised to be gone after a day.
   */
  copyTo(path: string, { withOrigins = true } = {}) {
    if (existsSync(path)) throw new Error(`${path} exists already.`);
    this.#run("VACUUM INTO ?", path);
    chmodSync(path, 0o600);
    if (withOrigins) return;
    const copy = new DatabaseSync(path);
    try {
      copy.exec("PRAGMA secure_delete = ON; UPDATE loans SET origin = NULL WHERE origin IS NOT NULL;");
    } finally {
      copy.close();
    }
  }
  /** Throws when the file is damaged or cannot be written. */
  check() {
    this.setMeta("checkedAt", new Date().toISOString());
  }
  isIntact(): boolean {
    return this.#get("PRAGMA integrity_check")?.integrity_check === "ok";
  }

  /** The names come from this program, never from a request. */
  #update(table: string, key: string, id: SQLInputValue, values: object) {
    const inputs = Object.values(values).map((value) =>
      typeof value === "boolean" ? Number(value) : (value ?? null),
    );
    const names = Object.keys(values).map((name) => `${name} = ?`);
    this.#run(`UPDATE ${table} SET ${names.join(", ")} WHERE ${key} = ?`, ...inputs, id);
  }
  #run(sql: string, ...values: SQLInputValue[]) {
    return this.#db.prepare(sql).run(...values);
  }
  #get(sql: string, ...values: SQLInputValue[]): Row | undefined {
    return this.#db.prepare(sql).get(...values) as Row | undefined;
  }
  #all(sql: string, ...values: SQLInputValue[]): Row[] {
    return this.#db.prepare(sql).all(...values) as Row[];
  }
}

/** Held for the life of the process, so a second one cannot use the same permits. The system frees it on a kill. */
export function lockDatabase(path: string): DatabaseSync {
  const lock = new DatabaseSync(`${path}.lock`, { timeout: 0 });
  try {
    lock.exec("BEGIN EXCLUSIVE");
  } catch {
    throw new Error("Another bowrn service already uses this database.");
  }
  return lock;
}
