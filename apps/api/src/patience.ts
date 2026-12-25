/**
 * "It is not there" can also come from a server that is behind, and acting on it deletes permits for good.
 * So an absence counts only once it has been seen all the time for a while.
 */
export class Patience {
  readonly #since = new Map<string, number>();

  /** Whether this has been so for long enough. Starts counting the first time it is asked. */
  hasLasted(key: string, seconds: number, now = Date.now() / 1000): boolean {
    const since = this.#since.get(key) ?? now;
    this.#since.set(key, since);
    return now - since >= seconds;
  }

  /** It was not so after all, or it no longer matters. */
  forget(key: string) {
    this.#since.delete(key);
  }
}
