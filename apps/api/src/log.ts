/** Structured lines for the system journal. Callers pass no keys, signatures, permits or request bodies. */
export type Log = (event: string, details?: Record<string, string | number | undefined>) => void;

export const log: Log = (event, details) => {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), event, ...details })}\n`);
};

/** Enough to find an address again, too little to list who uses bowrn. */
export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

export const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
