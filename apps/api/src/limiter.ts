const MAX_KEYS = 100_000;

/** Counts what each caller did in a stretch of time. Kept in memory only, so a restart starts again from zero. */
export class Limiter {
  readonly #counts = new Map<string, { used: number; endsAt: number }>();

  /** Uses one of `limit` turns per `seconds`. False when none is left. */
  take(key: string, limit: number, seconds: number, now = Date.now() / 1000): boolean {
    const saved = this.#counts.get(key);
    if (saved && saved.endsAt > now) {
      if (saved.used >= limit) return false;
      saved.used++;
      return true;
    }
    if (this.#counts.size >= MAX_KEYS) this.#makeRoom(now);
    this.#counts.delete(key);
    this.#counts.set(key, { used: 1, endsAt: now + seconds });
    return true;
  }

  #makeRoom(now: number) {
    for (const [key, { endsAt }] of this.#counts) if (endsAt <= now) this.#counts.delete(key);
    for (const key of this.#counts.keys()) {
      if (this.#counts.size < MAX_KEYS) return;
      this.#counts.delete(key);
    }
  }
}
