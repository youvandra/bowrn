import type { Config } from "./config.ts";
import { type Log, reasonOf } from "./log.ts";
import type { Store } from "./store.ts";

const EVERY_SECONDS = 60;
const TIMEOUT_MS = 5_000;

/**
 * Tells a monitor outside this server that the service works, and which alarms are on. Silence is a sign as well: the
 * monitor calls the operator when it hears nothing. It speaks the protocol of Healthchecks.io, where a check that is
 * already down does not call again. So the two go to checks of their own, and an alarm never hides a silence.
 */
export class Pulse {
  readonly #urls: NonNullable<Config["monitor"]>;
  readonly #store: Store;
  readonly #log: Log;
  #sentAt = Number.NEGATIVE_INFINITY;
  #reported = new Set<string>();

  constructor(urls: NonNullable<Config["monitor"]>, store: Store, log: Log) {
    this.#urls = urls;
    this.#store = store;
    this.#log = log;
  }

  /** Called after each good round of work. */
  async beat(now: number) {
    const alarms = this.#store.alarms().map(({ key }) => key);
    const isNew = alarms.some((key) => !this.#reported.has(key));
    if (!isNew && now - this.#sentAt < EVERY_SECONDS) return;
    this.#sentAt = now;
    await Promise.all([this.#send(this.#urls.pulseUrl, ""), this.#report(alarms, isNew)]);
  }

  async #report(alarms: string[], isNew: boolean) {
    const { alarmUrl } = this.#urls;
    // A monitor speaks up only when things turn bad, so a second alarm needs a good moment before it.
    if (alarms.length === 0 || (isNew && this.#reported.size > 0)) {
      if (!(await this.#send(alarmUrl, ""))) return;
    }
    // Only the names: a transaction hash would lead to somebody's address.
    if (alarms.length > 0) {
      if (!(await this.#send(`${alarmUrl}/fail`, `${alarms.join("\n")}\nRun bowrnctl status.`))) return;
    }
    this.#reported = new Set(alarms);
  }

  /** Whether the monitor heard it. */
  async #send(url: string, body: string): Promise<boolean> {
    try {
      const response = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`The monitor answered ${response.status}.`);
      return true;
    } catch (error) {
      this.#log("pulse.failed", { reason: reasonOf(error) });
      return false;
    }
  }
}
