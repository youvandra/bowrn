import { type FeeBumpTransaction, type OperationRecord, StrKey, Transaction } from "@stellar/stellar-sdk";
import { toHex } from "../../src/bytes.ts";
import type { Ledger, LedgerAccount, Submission } from "../../src/ledger.ts";
import { toUnits } from "../../src/money.ts";
import { isSignedBy } from "../../src/signer.ts";

interface State {
  sequence: bigint;
  sequenceTime: number;
  xlm: bigint;
  usdc?: { balance: bigint; limit: bigint; authorized: boolean };
  /** Entries whose reserve the sponsor covers. */
  sponsored: number;
  sponsor?: string;
  otherEntries: number;
  memoRequired: boolean;
}

/** What goes wrong with one submission: the network never sees it, or it applies and the answer is lost. */
export type Loss = "before" | "after";

const RESERVE = 5_000_000n;
const NO_LIMIT = toUnits("922337203685.4775807");
const FIRST_LEDGER = 1_000;

/** Stops a transaction with the code Stellar would give. */
class Refusal extends Error {}
const refuseIf = (condition: boolean, code: string) => {
  if (condition) throw new Refusal(code);
};

/** Stellar in memory, limited to the operations bowrn uses. It checks signatures, numbers, time and reserves. */
export class FakeLedger implements Ledger {
  readonly losses: Loss[] = [];
  /** Every submission that arrived, also refused ones. */
  submissions = 0;
  #accounts = new Map<string, State>();
  readonly #results = new Map<string, boolean>();
  /** XLM each closing paid to its sponsor, by transaction hash. */
  readonly merged = new Map<string, bigint>();
  readonly mergedInto = new Map<string, string>();
  /** Called while a closing is being applied, for something that lands just before it. */
  onMerge: (address: string) => void = () => undefined;
  /** XLM set aside for addresses that no longer exist. */
  readonly setAside: { address: string; amount: string }[] = [];
  readonly #start = Date.now() / 1000;
  readonly #ledgerSeconds: number;
  #skipped = 0;
  #current = "";

  constructor({ ledgerSeconds = 5 } = {}) {
    this.#ledgerSeconds = ledgerSeconds;
  }

  /** Moves the network's clock, not the client's. */
  skip(seconds: number) {
    this.#skipped += seconds;
  }

  fund(address: string, { xlm = "10", usdc, limit, authorized = true, memoRequired = false }: Funding = {}) {
    this.#accounts.set(address, {
      sequence: BigInt(this.#sequence()) << 32n,
      sequenceTime: this.#closedAt(),
      xlm: toUnits(xlm),
      ...(usdc !== undefined && {
        usdc: { balance: toUnits(usdc), limit: limit ? toUnits(limit) : NO_LIMIT, authorized },
      }),
      sponsored: 0,
      otherEntries: 0,
      memoRequired,
    });
  }

  /** USDC that arrives from outside, such as an exchange. */
  deposit(address: string, amount: string) {
    const line = this.#accounts.get(address)?.usdc;
    if (!line || line.balance + toUnits(amount) > line.limit) throw new Error("The deposit was refused.");
    line.balance += toUnits(amount);
  }

  /** XLM that arrives from outside. */
  giveXlm(address: string, amount: string) {
    this.#need(address, "op_no_destination").xlm += toUnits(amount);
  }

  setAuthorized(address: string, authorized: boolean) {
    const line = this.#need(address, "op_no_destination").usdc;
    if (line) line.authorized = authorized;
  }

  setLimit(address: string, limit: string) {
    const line = this.#need(address, "op_no_destination").usdc;
    if (line) line.limit = toUnits(limit);
  }

  /** Addresses whose reserve this sponsor covers. */
  coveredBy(sponsor: string): string[] {
    return [...this.#accounts].flatMap(([address, state]) =>
      state.sponsored > 0 && state.sponsor === sponsor ? [address] : [],
    );
  }

  async latest() {
    return { sequence: this.#sequence(), closedAt: this.#closedAt() };
  }

  async account(address: string): Promise<LedgerAccount | undefined> {
    const state = this.#accounts.get(address);
    if (!state) return undefined;
    const { sequence, xlm, usdc, sponsored, otherEntries, memoRequired } = state;
    const spendable = xlm - reserveOf(state);
    return {
      sequence: sequence.toString(),
      xlm,
      spendableXlm: spendable > 0n ? spendable : 0n,
      ...(usdc && {
        usdc: {
          balance: usdc.balance,
          spendable: usdc.balance,
          room: usdc.limit - usdc.balance,
          limit: usdc.limit,
          authorized: usdc.authorized,
        },
      }),
      sponsoredEntries: sponsored,
      otherEntries,
      memoRequired,
    };
  }

  async transaction(hash: string) {
    const successful = this.#results.get(hash);
    return successful === undefined ? undefined : { successful };
  }

  async feePerOperation() {
    return 1_000;
  }

  async submit(outer: Transaction | FeeBumpTransaction): Promise<Submission> {
    this.submissions++;
    const loss = this.losses.shift();
    if (loss === "before") return { outcome: "unknown" };
    const result = this.#apply(outer);
    return loss === "after" ? { outcome: "unknown" } : result;
  }

  #apply(outer: Transaction | FeeBumpTransaction): Submission {
    const inner = outer instanceof Transaction ? outer : outer.innerTransaction;
    const hashes = [toHex(outer.hash()), toHex(inner.hash())];
    // Horizon answers a repeated transaction with its first result.
    if (hashes.some((hash) => this.#results.get(hash))) return { outcome: "applied" };
    try {
      this.#admit(outer, inner);
    } catch (error) {
      return { outcome: "rejected", codes: [codeOf(error)] };
    }
    this.#current = toHex(inner.hash());
    const before = structuredClone(this.#accounts);
    try {
      for (const operation of inner.operations) this.#run(operation, inner.source);
      for (const state of this.#accounts.values()) {
        refuseIf(state.xlm < reserveOf(state), "op_low_reserve");
      }
    } catch (error) {
      this.#accounts = before;
      for (const hash of hashes) this.#results.set(hash, false);
      return { outcome: "failed", codes: ["tx_failed", codeOf(error)] };
    }
    for (const hash of hashes) this.#results.set(hash, true);
    return { outcome: "applied" };
  }

  /** Checks what the network checks before a transaction enters a ledger, then takes its fee and number. */
  #admit(outer: Transaction | FeeBumpTransaction, inner: Transaction) {
    const now = this.#closedAt();
    const { minTime = "0", maxTime = "0" } = inner.timeBounds ?? {};
    const lastLedger = inner.ledgerBounds?.maxLedger ?? 0;
    refuseIf(now < Number(minTime), "tx_too_early");
    refuseIf(maxTime !== "0" && now > Number(maxTime), "tx_too_late");
    refuseIf(lastLedger !== 0 && this.#sequence() >= lastLedger, "tx_too_late");

    const source = this.#need(inner.source, "tx_no_source_account");
    const next = BigInt(inner.sequence);
    const lowest = inner.minAccountSequence === undefined ? next - 1n : BigInt(inner.minAccountSequence);
    refuseIf(source.sequence < lowest || source.sequence >= next, "tx_bad_seq");
    refuseIf(
      now - source.sequenceTime < Number(inner.minAccountSequenceAge ?? 0),
      "tx_bad_minseq_age_or_gap",
    );

    const signers = new Set([inner.source, ...inner.operations.map(({ source }) => source ?? inner.source)]);
    refuseIf(![...signers].every((address) => isSignedBy(inner, address)), "tx_bad_auth");
    const payer = outer instanceof Transaction ? inner.source : outer.feeSource;
    refuseIf(!isSignedBy(outer, payer), "tx_bad_auth");
    const purse = this.#need(payer, "tx_no_source_account");
    refuseIf(purse.xlm - reserveOf(purse) < BigInt(outer.fee), "tx_insufficient_balance");

    purse.xlm -= BigInt(outer.fee);
    this.#setSequence(source, next);
  }

  #run(operation: OperationRecord, transactionSource: string) {
    const address = operation.source ?? transactionSource;
    const state = this.#need(address, "op_no_source_account");
    switch (operation.type) {
      case "beginSponsoringFutureReserves":
      case "endSponsoringFutureReserves":
        return;
      case "createAccount":
        refuseIf(this.#accounts.has(operation.destination), "op_already_exists");
        this.fund(operation.destination, { xlm: operation.startingBalance });
        Object.assign(this.#need(operation.destination, ""), { sponsored: 2, sponsor: address });
        return;
      case "changeTrust":
        return changeTrust(state, toUnits(operation.limit));
      case "accountMerge":
        return this.#merge(address, state, operation.destination);
      case "createClaimableBalance":
        refuseIf(state.xlm < toUnits(operation.amount), "op_underfunded");
        state.xlm -= toUnits(operation.amount);
        this.setAside.push({ address: operation.claimants[0]?.destination ?? "", amount: operation.amount });
        return;
      case "bumpSequence":
        if (BigInt(operation.bumpTo) > state.sequence) this.#setSequence(state, BigInt(operation.bumpTo));
        return;
      case "payment":
        return this.#pay(state, operation);
      case "revokeAccountSponsorship":
        this.#need(operation.account, "op_does_not_exist").sponsored -= 2;
        return;
      case "revokeTrustlineSponsorship":
        this.#need(operation.account, "op_does_not_exist").sponsored -= 1;
        return;
      default:
        throw new Error(`The fake ledger has no ${operation.type}.`);
    }
  }

  #merge(address: string, state: State, destination: string) {
    refuseIf(state.usdc !== undefined || state.otherEntries > 0, "op_has_sub_entries");
    refuseIf(state.sequence >= BigInt(this.#sequence()) << 32n, "op_seq_num_too_far");
    this.onMerge(address);
    this.#need(destination, "op_no_account").xlm += state.xlm;
    this.merged.set(this.#current, state.xlm);
    this.mergedInto.set(this.#current, destination);
    this.#accounts.delete(address);
  }

  #pay(from: State, operation: Extract<OperationRecord, { type: "payment" }>) {
    const amount = toUnits(operation.amount);
    const to = this.#need(accountOf(operation.destination), "op_no_destination");
    if (operation.asset.isNative()) {
      refuseIf(from.xlm < amount, "op_underfunded");
      from.xlm -= amount;
      to.xlm += amount;
      return;
    }
    if (!from.usdc || from.usdc.balance < amount) throw new Refusal("op_underfunded");
    if (!to.usdc) throw new Refusal("op_no_trust");
    refuseIf(to.usdc.balance + amount > to.usdc.limit, "op_line_full");
    from.usdc.balance -= amount;
    to.usdc.balance += amount;
  }

  #need(address: string, code: string): State {
    const state = this.#accounts.get(address);
    if (!state) throw new Refusal(code);
    return state;
  }

  #setSequence(state: State, sequence: bigint) {
    state.sequence = sequence;
    state.sequenceTime = this.#closedAt();
  }

  #sequence() {
    return FIRST_LEDGER + Math.floor((Date.now() / 1000 + this.#skipped - this.#start) / this.#ledgerSeconds);
  }

  #closedAt() {
    return Math.floor(this.#start + (this.#sequence() - FIRST_LEDGER) * this.#ledgerSeconds);
  }
}

export interface Funding {
  xlm?: string;
  /** Leave out for an account that does not accept USDC. */
  usdc?: string;
  limit?: string;
  authorized?: boolean;
  memoRequired?: boolean;
}

function changeTrust(state: State, limit: bigint) {
  if (!state.usdc) {
    // Trust is added inside a sponsored opening only.
    state.sponsored += 1;
    state.usdc = { balance: 0n, limit, authorized: true };
    return;
  }
  refuseIf(limit < state.usdc.balance, "op_invalid_limit");
  if (limit === 0n) {
    state.sponsored -= state.sponsored > 0 ? 1 : 0;
    delete state.usdc;
    return;
  }
  state.usdc.limit = limit;
}

const reserveOf = ({ usdc, sponsored, otherEntries }: State) =>
  BigInt(2 + (usdc ? 1 : 0) + otherEntries - sponsored) * RESERVE;

function accountOf(address: string): string {
  if (!StrKey.isValidMed25519PublicKey(address)) return address;
  return StrKey.encodeEd25519PublicKey(StrKey.decodeMed25519PublicKey(address).subarray(0, 32));
}

function codeOf(error: unknown): string {
  if (error instanceof Refusal) return error.message;
  throw error;
}
