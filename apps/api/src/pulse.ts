import { type Log, reasonOf } from "./log.ts";
import type { Store } from "./store.ts";

const EVERY_SECONDS = 60;
const TIMEOUT_MS = 5_000;

/**
 * Tells a monitor outside this server that the service works, or which alarms are on. Silence is a sign as well: the
 * monitor calls the operator when it hears nothing. It speaks the protocol of Healthchecks.io.
 */
export class Pulse {
  readonly #url: string;
  readonly #store: Store;
  readonly #log: Log;
  #sentAt = Number.NEGATIVE_INFINITY;
  #reported = new Set<string>();

  constructor(url: string, store: Store, log: Log) {
    this.#url = url;
    this.#store = store;
    this.#log = log;
  }

  /** Called after each good round of work. */
  async beat(now: number) {
    const alarms = this.#store.alarms().map(({ key }) => key);
    const isNew = alarms.some((key) => !this.#reported.has(key));
    if (!isNew && now - this.#sentAt < EVERY_SECONDS) return;
    this.#sentAt = now;
    try {
      // A monitor speaks up only when things turn bad, so a second alarm needs a good moment before it.
      if (alarms.length === 0 || (isNew && this.#reported.size > 0)) await this.#send("", "");
      // Only the names: a transaction hash would lead to somebody's address.
      if (alarms.length > 0) await this.#send("/fail", `${alarms.join("\n")}\nRun bowrnctl status.`);
      this.#reported = new Set(alarms);
    } catch (error) {
      this.#log("pulse.failed", { reason: reasonOf(error) });
    }
  }

  async #send(end: string, body: string) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const response = await fetch(this.#url + end, { method: "POST", body, signal });
    if (!response.ok) throw new Error(`The monitor answered ${response.status}.`);
  }
}
