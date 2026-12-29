/** Every failure a caller can act on. `retryable` means the same call may succeed later without a change. */
export const ERRORS = {
  terms_over_limit: {
    retryable: false,
    message: "The service asks for more than your limits allow. Nothing was signed.",
  },
  terms_changed: {
    retryable: false,
    message: "The terms changed since they were accepted. Show them again. Nothing was signed.",
  },
  bad_offer: {
    retryable: false,
    message: "The service proposed something other than opening this address. Nothing was signed.",
  },
  bad_signature: { retryable: false, message: "A signature does not match this address." },
  bad_key_file: { retryable: false, message: "The key file cannot be used." },
  sdk_outdated: { retryable: false, message: "This SDK version is no longer supported. Update @bowrn/sdk." },
  stale_offer: { retryable: true, message: "The offer expired before it was used. Ask for a new one." },
  address_exists: { retryable: false, message: "This address is already open on Stellar, outside bowrn." },
  not_found: { retryable: false, message: "bowrn has not opened this address." },
  not_allowed: { retryable: false, message: "This sign-in may not use that address." },
  not_invited: { retryable: false, message: "Opening an address needs an invitation for now." },
  signed_out: { retryable: false, message: "The sign-in is missing or has expired. Sign in again." },
  invoice_over: { retryable: false, message: "This invoice takes no more payments." },
  too_many_invoices: {
    retryable: false,
    message: "This address has as many open invoices as it can. Close one first. Nothing was signed.",
  },
  not_active: { retryable: false, message: "This address is not active, so it cannot pay." },
  capacity_full: {
    retryable: true,
    message: "bowrn is covering as many addresses as it can right now. Nothing was signed.",
  },
  busy: {
    retryable: true,
    message: "Other addresses are opening right now, one at a time. Nothing was signed. Try again.",
  },
  paused: { retryable: true, message: "New addresses are paused. Existing addresses keep working." },
  rate_limited: { retryable: true, message: "Too many requests. Wait a moment and try again." },
  bad_amount: { retryable: false, message: "The amount must be above zero with at most seven decimals." },
  bad_memo: { retryable: false, message: "This memo is not valid for its type." },
  bad_payment: { retryable: false, message: "This is not a saved payment from this address." },
  bad_destination: { retryable: false, message: "This is not a Stellar address that can receive a payment." },
  destination_missing: {
    retryable: false,
    message: "The destination is not open on Stellar, so it cannot receive USDC.",
  },
  destination_no_usdc: { retryable: false, message: "The destination does not accept this amount of USDC." },
  memo_required: { retryable: false, message: "The destination requires a memo. Ask its owner for it." },
  insufficient_usdc: { retryable: false, message: "The address holds less USDC than this payment." },
  insufficient_xlm: {
    retryable: false,
    message: "The address has too little spare XLM for the network fee.",
  },
  timeout: { retryable: true, message: "The wait ended before anything happened." },
  stellar_unavailable: { retryable: true, message: "Stellar did not answer. Nothing was signed." },
  unavailable: { retryable: true, message: "The service or the network did not answer." },
} as const;

export type BowrnErrorCode = keyof typeof ERRORS;

export const isErrorCode = (value: unknown): value is BowrnErrorCode =>
  typeof value === "string" && Object.hasOwn(ERRORS, value);

export class BowrnError extends Error {
  readonly code: BowrnErrorCode;
  readonly retryable: boolean;
  /** When the same call can work again, where the service knows it. */
  readonly retryAt?: Date;

  constructor(code: BowrnErrorCode, options: { detail?: string; cause?: unknown; retryAt?: Date } = {}) {
    const { message, retryable } = ERRORS[code];
    super(options.detail ? `${message} (${options.detail})` : message, { cause: options.cause });
    this.name = "BowrnError";
    this.code = code;
    this.retryable = retryable;
    if (options.retryAt) this.retryAt = options.retryAt;
  }
}
