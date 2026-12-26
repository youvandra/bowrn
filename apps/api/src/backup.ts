import { readFile, rm } from "node:fs/promises";
import { Encrypter } from "age-encryption";
import { AwsClient } from "aws4fetch";
import type { Config } from "./config.ts";
import { type Log, reasonOf } from "./log.ts";
import type { Store } from "./store.ts";

const EVERY_SECONDS = 3_600;
const RETRY_SECONDS = 60;
/** An offer lives for about a minute, and its opening waits for this. */
const TIMEOUT_MS = 8_000;

/**
 * Keeps copies of the database outside this server, encrypted for a key that is not on it.
 * A reserve comes back only with the permits in the database, so nothing opens before its permits are in a copy.
 */
export class Backup {
  readonly #target: NonNullable<Config["backup"]>;
  readonly #database: string;
  readonly #store: Store;
  readonly #log: Log;
  readonly #client: AwsClient;
  #triedAt = Number.NEGATIVE_INFINITY;
  #works = false;

  constructor(target: NonNullable<Config["backup"]>, database: string, store: Store, log: Log) {
    this.#target = target;
    this.#database = database;
    this.#store = store;
    this.#log = log;
    this.#client = new AwsClient(target.credentials);
  }

  /** Whether the last copy arrived. Until one did, nothing is known to work. */
  get works(): boolean {
    return this.#works;
  }

  /** Whether the permits of this loan are in a copy outside. Makes that copy when there is none. */
  async covers(loanId: number): Promise<boolean> {
    return loanId <= this.#newestCopied() || this.send();
  }

  /** Copies once an hour, and every minute while it fails. */
  async refresh(now: number) {
    if (now - this.#triedAt >= (this.#works ? EVERY_SECONDS : RETRY_SECONDS)) await this.send();
  }

  /** Makes one copy now. Returns whether it arrived. */
  async send(): Promise<boolean> {
    const now = Date.now();
    this.#triedAt = now / 1000;
    try {
      // Read first: a loan added while the copy is made may be missing from it.
      const newest = this.#store.newestLoan();
      await this.#upload(`${new Date(now).toISOString().replaceAll(":", "-")}.db.age`);
      this.#store.setMeta("copiedLoan", String(Math.max(newest, this.#newestCopied())));
      this.#store.setMeta("copiedAt", new Date(now).toISOString());
      this.#store.clear("backup");
      this.#works = true;
    } catch (error) {
      this.#works = false;
      this.#log("backup.failed", { reason: reasonOf(error) });
      const message = "The database cannot be copied outside this server, so no address opens.";
      if (this.#store.raise("backup", message, Math.floor(now / 1000)))
        this.#log("alarm", { key: "backup", message });
    }
    return this.#works;
  }

  #newestCopied(): number {
    return Number(this.#store.meta("copiedLoan") ?? 0);
  }

  async #upload(name: string) {
    // Next to the database, because that folder is closed to other users.
    const copy = `${this.#database}.${crypto.randomUUID()}.copy`;
    try {
      this.#store.copyTo(copy, { withOrigins: false });
      const encrypter = new Encrypter();
      encrypter.addRecipient(this.#target.recipient);
      const body = await encrypter.encrypt(await readFile(copy));
      const request = await this.#client.sign(`${this.#target.url}/${name}`, {
        method: "PUT",
        body: new Uint8Array(body),
      });
      const response = await fetch(request, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "error" });
      if (!response.ok) throw new Error(`The backup storage answered ${response.status}.`);
    } finally {
      await rm(copy, { force: true });
    }
  }
}
