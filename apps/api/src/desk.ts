import {
  type AddressStatus,
  approvalOf,
  attachSignature,
  BowrnError,
  baseForLedger,
  buildInvoicePermits,
  buildOpening,
  buildPermits,
  fromUnits,
  HANDOVER_XLM,
  INVOICE_VERSION,
  type Invoice,
  type InvoiceOffer,
  type InvoicePermit,
  type InvoiceWish,
  isAmount,
  type LedgerAccount,
  ledgerOfBase,
  type Offer,
  type OpeningKind,
  PERMIT_VERSION,
  type Permit,
  parseAmount,
  pause,
  toUnits,
} from "@bowrn/sdk/protocol";
import { Account, Asset, Claimant, Keypair, Operation, type Transaction } from "@stellar/stellar-sdk";
import type { Caller } from "./access.ts";
import type { Backup } from "./backup.ts";
import type { Chain, Snapshot } from "./chain.ts";
import type { Config } from "./config.ts";
import { decide, isFrozen, type Step } from "./decide.ts";
import { type Availability, Gate } from "./gate.ts";
import { canTake, decideInvoice, stateOf } from "./invoices.ts";
import { Line } from "./line.ts";
import { type Log, reasonOf, short } from "./log.ts";
import { type OnFinished, Outbox } from "./outbox.ts";
import { Patience } from "./patience.ts";
import type { Agreed, Loan, Send, Store } from "./store.ts";

/** An offer lives this many ledgers, about a minute. The SDK refuses more than 60. */
const OFFER_LEDGERS = 12;
const MAX_OFFERS = 1_000;
/** How long one request waits for the ledger. The SDK gives up on a request after 20 seconds and asks again. */
const ACCEPT_WAIT_MS = 15_000;
const SPONSOR_EVERY = 60;
const BALANCE_LASTS = 10;
const MAX_BALANCES = 1_000;
/** Without a good look at the ledger for this long, nothing new opens. */
const LEDGER_LASTS = 60;
/** Anyone can ask whether the service is ready, and each look at the disk makes everything else wait. */
const DISK_LASTS = 5;
const MAX_WAIT_SECONDS = 3_600;
const DAY = 86_400;
/** Each open invoice locks a reserve of ours, so one address cannot have any number of them. */
const MAX_OPEN_INVOICES = 10;
const INVOICES_SHOWN = 50;
/** XLM that was sent to an invoice by mistake goes on to its payee, unless sending it costs more. */
const DUST = 100_000n;
/** What the test money pays at once. */
const TEST_PAYMENT = 50_000_000n;
/** Pause after a burned permit, in ticks: ten minutes. */
const BURN_TICKS = 120;
/** How long an address or a send has to stay unseen before that is believed: ten minutes, and 50 seconds. */
const MISSING_TICKS = 120;
const DOUBT_TICKS = 10;
/** Work that is due for this long needs a person: ten minutes. */
const LATE_TICKS = 120;
/** For the fee of one permit, on top of the XLM it hands over. */
const FEE_ROOM = 1_000_000n;

type Moving = Exclude<Step, { do: "wait" | "end" | "hold" }>;

interface Prepared {
  offer: Agreed;
  address: string;
  opening: Transaction;
  permits: (Permit | InvoicePermit)[];
  invoice?: { payee: string; amount: string; number: number };
}

interface Parts {
  config: Config;
  store: Store;
  chain: Chain;
  /** Undefined where the database is not copied, which only a testnet allows. */
  backup: Backup | undefined;
  log: Log;
}

/** Covers the reserve of new addresses, and gets it back when they are paid for or closed. */
export class Desk {
  readonly #config: Config;
  readonly #store: Store;
  readonly #chain: Chain;
  readonly #log: Log;
  readonly #gate: Gate;
  readonly #outbox: Outbox;
  readonly #backup: Backup | undefined;
  readonly #line = new Line();
  readonly #missing = new Patience();
  readonly #due = new Patience();
  readonly #offers = new Map<string, Prepared>();
  readonly #balances = new Map<string, { account: LedgerAccount | undefined; at: number }>();
  #snapshot: (Snapshot & { at: number }) | undefined;
  #disk: { at: number; error?: unknown } = { at: Number.NEGATIVE_INFINITY };
  #sponsorAt = Number.NEGATIVE_INFINITY;
  #queue: Promise<unknown> = Promise.resolve();

  constructor({ config, store, chain, backup, log }: Parts) {
    this.#config = config;
    this.#store = store;
    this.#chain = chain;
    this.#log = log;
    this.#backup = backup;
    this.#gate = new Gate(config, store, log, () => backup?.works ?? true);
    const { sponsor, network } = config;
    const doubtSeconds = this.#ticks(DOUBT_TICKS);
    this.#outbox = new Outbox({
      store,
      chain,
      sponsor,
      network,
      log,
      doubtSeconds,
      onFinished: this.#onFinished,
      isCopied: async (loanId) => backup?.covers(loanId) ?? true,
    });
  }

  availability(): Availability {
    return this.#isCurrent() ? this.#gate.availability(seconds()) : "paused";
  }

  reserves() {
    return this.#store.reserves();
  }

  /** Throws unless this service can do its work: it can write, and it saw the ledger a moment ago. */
  requireReady() {
    this.#checkDisk();
    if (!this.#isCurrent()) throw new Error("The ledger was not read recently.");
    if (!this.#gate.sponsor?.usdc) throw new Error("The sponsor account does not accept USDC.");
  }

  #checkDisk() {
    if (seconds() - this.#disk.at >= DISK_LASTS) {
      this.#disk = { at: seconds() };
      try {
        this.#store.check();
      } catch (error) {
        this.#disk.error = error;
      }
    }
    if (this.#disk.error) throw this.#disk.error;
  }

  /** Waits for the work under way, so a stop never cuts a send in half. */
  async idle() {
    await this.#queue;
  }

  /** Whether this address waits for its turn to open. */
  isInLine(address: string): boolean {
    return this.#line.has(address);
  }

  async offer(address: string, kind: OpeningKind, permitVersion: number, caller: Caller): Promise<Offer> {
    if (permitVersion !== PERMIT_VERSION) throw new BowrnError("sdk_outdated");
    if (kind === "restore") return this.#inTurn(() => this.#prepare(address, kind, caller));
    // Whoever cannot open anyway hears it before the wait.
    this.#requireOpen(address, caller);
    await this.#line.wait(address, () => !this.#outbox.isSponsorBusy());
    try {
      return await this.#inTurn(() => this.#prepare(address, kind, caller));
    } catch (error) {
      this.#line.leave(address);
      throw error;
    }
  }

  #requireOpen(address: string, caller: Caller) {
    this.#requireCurrent();
    this.#requireOpenable(address, "open");
    this.#requirePlace(address, caller);
  }

  async #prepare(address: string, kind: OpeningKind, caller: Caller): Promise<Offer> {
    if (kind === "open") this.#requireOpen(address, caller);
    else {
      this.#requireCurrent();
      this.#requireOpenable(address, kind);
    }
    if (kind === "open" && this.#outbox.isSponsorBusy()) throw new BowrnError("busy");

    const { network, sponsor, terms } = this.#config;
    const sender = kind === "open" ? sponsor.publicKey() : address;
    const { latest, base, opening } = await this.#draft(kind, address, sender);
    const offer: Offer = {
      id: crypto.randomUUID(),
      kind,
      permitVersion: PERMIT_VERSION,
      sponsor: sponsor.publicKey(),
      base,
      notBefore: Math.floor(seconds()) + terms.idleSeconds,
      opening: opening.toXDR(),
      terms,
    };
    this.#remember(
      { offer, address, opening, permits: buildPermits({ ...offer, address }, network) },
      latest,
    );
    return offer;
  }

  /** Builds an opening on the newest numbers. */
  async #draft(kind: OpeningKind, address: string, sender: string, limit?: string) {
    const [latest, account, source, fee] = await Promise.all([
      this.#chain.latest(),
      this.#chain.account(address),
      this.#chain.account(sender),
      this.#chain.feePerOperation(),
    ]);
    if (kind === "open" && account) throw new BowrnError("address_exists");
    if (!source) throw new BowrnError(kind === "open" ? "unavailable" : "not_found");
    const base = baseForLedger(latest.sequence + OFFER_LEDGERS);
    const inputs = {
      address,
      base,
      limit,
      source: new Account(sender, source.sequence),
      feePerOperation: String(fee),
    };
    return { latest: latest.sequence, base, opening: buildOpening(kind, inputs, this.#config.network) };
  }

  /** Proposes an address for one payment to an active address of ours. */
  async offerInvoice(wish: InvoiceWish & { version: number }): Promise<InvoiceOffer> {
    if (wish.version !== INVOICE_VERSION) throw new BowrnError("sdk_outdated");
    const { address } = wish;
    this.#requireInvoice(wish);
    await this.#line.wait(address, () => !this.#outbox.isSponsorBusy());
    try {
      return await this.#inTurn(() => this.#prepareInvoice(wish));
    } catch (error) {
      this.#line.leave(address);
      throw error;
    }
  }

  #requireInvoice({ payee, address, amount }: Pick<InvoiceWish, "payee" | "address" | "amount">) {
    if (!isAmount(parseAmount(amount))) throw new BowrnError("bad_amount");
    this.#requireCurrent();
    const owner = this.#store.loanOf(payee);
    if (owner?.state !== "active" || owner.kind === "invoice") throw new BowrnError("not_active");
    if (this.#store.invoiceCount(payee).open >= MAX_OPEN_INVOICES) throw new BowrnError("too_many_invoices");
    this.#requireOpenable(address, "open");
    this.#gate.require(seconds());
  }

  async #prepareInvoice(wish: InvoiceWish): Promise<InvoiceOffer> {
    this.#requireInvoice(wish);
    if (this.#outbox.isSponsorBusy()) throw new BowrnError("busy");
    const { payee, address, number, payWithinSeconds } = wish;
    const { network, terms } = this.#config;
    const sponsor = this.#config.sponsor.publicKey();
    const amount = fromUnits(toUnits(wish.amount));
    const [{ latest, base, opening }, owner] = await Promise.all([
      this.#draft("open", address, sponsor, amount),
      this.#chain.account(payee),
    ]);
    if (!canTake(owner, amount)) throw new BowrnError("destination_no_usdc");
    const id = crypto.randomUUID();
    const dueAt = Math.floor(seconds()) + payWithinSeconds;
    const permits = buildInvoicePermits({ address, sponsor, payee, amount, base, dueAt }, network);
    const offer: Agreed = { id, kind: "invoice", base, notBefore: dueAt, terms };
    this.#remember({ offer, address, opening, permits, invoice: { payee, amount, number } }, latest);
    return { id, version: INVOICE_VERSION, sponsor, base, dueAt, opening: opening.toXDR() };
  }

  /** Opens an invoice. Its payee has to have signed for it too, or anyone could fill someone else's list. */
  async acceptInvoice(
    offerId: string,
    address: string,
    signatures: string[],
    approval: string,
    admit: (payee: string) => Promise<Caller>,
  ): Promise<Invoice> {
    const prepared = this.#offers.get(offerId);
    const saved = this.#store.loanOfOffer(offerId);
    const payee =
      prepared?.invoice?.payee ?? (saved?.kind === "invoice" && this.#store.invoice(saved.id).payee);
    if (!payee) throw new BowrnError("stale_offer");
    if (prepared && !isApproved(prepared.opening, payee, approval)) throw new BowrnError("bad_signature");
    await this.#open(offerId, address, signatures, await admit(payee));
    return this.invoice(address);
  }

  invoice(address: string): Invoice {
    const loan = this.#store.loanOf(address);
    if (loan?.kind !== "invoice") throw new BowrnError("not_found");
    if (loan.state === "opening") throw new BowrnError("unavailable", { detail: "the address is opening" });
    return this.#describe(loan);
  }

  invoicesOf(payee: string): { invoices: Invoice[]; next: number } {
    const invoices = this.#store.invoicesOf(payee, INVOICES_SHOWN).map(({ loan }) => this.#describe(loan));
    return { invoices, next: this.#store.invoiceCount(payee).next };
  }

  #describe(loan: Loan): Invoice {
    const invoice = this.#store.invoice(loan.id);
    const { payee, amount, received, number, hash } = invoice;
    return {
      address: loan.address,
      payee,
      amount,
      received,
      state: stateOf(invoice),
      number,
      createdAt: iso(loan.createdAt),
      dueAt: iso(loan.notBefore),
      ...(hash && { hash }),
    };
  }

  /** Opens or restores an address with its owner's signatures. Repeating it gives the same address, opened once. */
  async accept(
    offerId: string,
    address: string,
    signatures: string[],
    caller: Caller,
  ): Promise<AddressStatus> {
    if (this.#offers.get(offerId)?.invoice) throw new BowrnError("stale_offer");
    await this.#open(offerId, address, signatures, caller);
    return this.status(address);
  }

  async #open(offerId: string, address: string, signatures: string[], caller: Caller) {
    const loan = await this.#inTurn(async () => {
      const saved = this.#store.loanOfOffer(offerId);
      if (saved) return saved;
      const { loan, send } = this.#commit(offerId, address, signatures, caller);
      await this.#outbox.deliver(send, { isFirst: true });
      return loan;
    });
    if (loan.address !== address) throw new BowrnError("stale_offer");

    const end = Date.now() + ACCEPT_WAIT_MS;
    while (this.#store.loan(loan.id).state === "opening" && Date.now() < end) {
      await pause(Math.min(1_000, this.#config.tickMs));
      await this.#inTurn(() => this.#deliverFor(loan.id));
    }
    const { state } = this.#store.loan(loan.id);
    if (state === "not_opened") throw new BowrnError("stale_offer");
    if (state === "opening")
      throw new BowrnError("unavailable", { detail: "the ledger has not answered yet" });
  }

  async status(address: string): Promise<AddressStatus> {
    const loan = this.#store.loanOf(address);
    if (!loan || loan.kind === "invoice") throw new BowrnError("not_found");
    if (loan.state === "opening") throw new BowrnError("unavailable", { detail: "the address is opening" });
    const account = loan.state === "closed" ? undefined : await this.#balancesOf(address);
    if (!account && (loan.state === "waiting" || loan.state === "frozen")) {
      throw new BowrnError("unavailable", { detail: "the ledger does not show the address now" });
    }
    const { notBefore, frozenAt, terms } = loan;
    return {
      address,
      // An owner can also close an address without us.
      state: account ? (loan.state as AddressStatus["state"]) : "closed",
      usdc: fromUnits(account?.usdc?.balance ?? 0n),
      xlm: fromUnits(account?.xlm ?? 0n),
      ...(loan.state === "waiting" && { depositBefore: iso(notBefore) }),
      ...((loan.state === "waiting" || loan.state === "frozen") && {
        closesAfter: iso(Math.max(notBefore, frozenAt ?? notBefore) + terms.graceSeconds),
      }),
      events: this.#store.events(address),
    };
  }

  /** How much test money an address gets. An invoice refuses more than what is missing on it. */
  testAmount(address: string): string {
    const loan = this.#store.loanOf(address);
    if (loan?.kind !== "invoice") return fromUnits(TEST_PAYMENT);
    const invoice = this.#store.invoice(loan.id);
    const missing = toUnits(invoice.amount) - toUnits(invoice.received);
    if (stateOf(invoice) !== "open" || missing <= 0n) throw new BowrnError("invoice_over");
    return fromUnits(missing < TEST_PAYMENT ? missing : TEST_PAYMENT);
  }

  /** Test money is for addresses opened here, so the faucet is of no use to anyone else. */
  requireKnown(address: string) {
    if (!this.#store.loanOf(address)) throw new BowrnError("not_found");
  }

  /** One round of work: settle what is unclear, look at the ledger once, then act where something is due. */
  async cycle(): Promise<void> {
    for (const { loanId } of this.#store.pendingSends()) await this.#inTurn(() => this.#deliverFor(loanId));
    for (const { loanId, kind, createdAt } of this.#store.pendingSends())
      if (seconds() - createdAt >= this.#ticks(LATE_TICKS))
        this.#alarm(alarmOf(loanId), `A ${kind} for loan ${loanId} is still without an answer.`);
    const snapshot = await this.#chain.sponsored(this.#config.sponsor.publicKey());
    const at = seconds();
    if (at - this.#sponsorAt >= SPONSOR_EVERY) await this.#readSponsor();
    await this.#gate.refreshPrice(at);
    await this.#backup?.refresh(at);
    // Last, because from here on the service counts as ready and can open addresses.
    this.#snapshot = { ...snapshot, at };
    for (const { id } of this.#store.covered()) await this.#inTurn(() => this.#advance(id, snapshot));
    for (const { id } of this.#store.owedRefunds()) await this.#inTurn(() => this.#refund(id));
    this.#findStrangers(snapshot);
    this.#store.forgetOrigins(Math.floor(at) - DAY);
  }

  /** Checks an acceptance completely, then saves it with its permits. From here on it survives a crash. */
  #commit(
    offerId: string,
    address: string,
    signatures: string[],
    caller: Caller,
  ): { loan: Loan; send: Send } {
    const prepared = this.#offers.get(offerId);
    if (prepared?.address !== address) throw new BowrnError("stale_offer");
    const { offer, opening, permits, invoice } = prepared;
    const transactions = [opening, ...permits.map(({ transaction }) => transaction)];
    const signed =
      signatures.length === transactions.length &&
      transactions.every((transaction, index) =>
        attachSignature(transaction, address, signatures[index] ?? ""),
      );
    // A half signed offer is of no use to anyone, so it is asked for again.
    this.#offers.delete(offerId);
    this.#line.leave(address);
    if (!signed) throw new BowrnError("bad_signature");

    if (invoice) this.#requireInvoice({ ...invoice, address });
    else {
      this.#requireCurrent();
      this.#requireOpenable(address, offer.kind === "restore" ? "restore" : "open");
      if (offer.kind === "open") this.#requirePlace(address, caller);
    }
    if (offer.kind !== "restore" && this.#outbox.isSponsorBusy()) throw new BowrnError("stale_offer");
    return this.#store.atomically(() => {
      const loan = this.#store.addLoan(offer, address, permits, caller, Math.floor(seconds()));
      if (invoice) this.#store.addInvoice({ ...invoice, loanId: loan.id });
      return { loan, send: this.#outbox.addOpening(loan, opening) };
    });
  }

  /** Whether this caller may take a place, and whether there is one. A restore takes none. */
  #requirePlace(address: string, { userId, origin, mayOpen }: Caller) {
    if (!mayOpen) throw new BowrnError("not_invited");
    if (userId && this.#store.hasOtherAddress(userId, address)) throw new BowrnError("not_allowed");
    const { openingsPerDay } = this.#config.limits;
    const oldest = this.#store.openingBefore(origin, Math.floor(seconds()) - DAY, openingsPerDay);
    if (oldest !== undefined)
      throw new BowrnError("rate_limited", { retryAt: new Date((oldest + DAY) * 1000) });
    this.#gate.require(seconds());
  }

  #requireOpenable(address: string, kind: OpeningKind) {
    if (this.#store.isOpening(address))
      throw new BowrnError("unavailable", { detail: "the address is opening" });
    const loan = this.#store.loanOf(address);
    const covered = loan?.state === "waiting" || loan?.state === "frozen";
    if (kind === "open") {
      if (covered) throw new BowrnError("address_exists");
      return;
    }
    if (!loan || !covered) throw new BowrnError("not_found");
    // The USDC on it is ours by now. In a moment it is closed, and can be opened again.
    if (loan.toppedUp) throw new BowrnError("unavailable", { detail: "the address is closing" });
    if (this.#pendingFor(loan.id)) throw new BowrnError("unavailable", { detail: "the address is busy" });
  }

  /** Decides on the shared snapshot, and looks again before anything is sent. */
  async #advance(id: number, snapshot: Snapshot) {
    const loan = this.#store.loan(id);
    const covered = loan.state === "waiting" || loan.state === "frozen";
    if (!covered || this.#pendingFor(id) || this.#store.isOpening(loan.address)) return;
    const seen = snapshot.accounts.get(loan.address);
    const account = seen ?? (await this.#chain.account(loan.address));
    if (account) this.#missing.forget(loan.address);
    const step = this.#look(loan, account, snapshot.ledger);
    if (step.do === "wait" || step.do === "end") this.#due.forget(alarmOf(id));
    if (step.do === "wait") return this.#store.clear(alarmOf(id));
    if (step.do === "hold") return this.#alarm(alarmOf(id), step.reason);
    if (step.do === "end") {
      // Our own closing is recorded when it applies. This one the owner did, or the server is wrong.
      const isGone = account || this.#missing.hasLasted(loan.address, this.#ticks(MISSING_TICKS));
      return isGone ? this.#end(loan, step.state) : undefined;
    }
    if (this.#due.hasLasted(alarmOf(id), this.#ticks(LATE_TICKS)))
      this.#alarm(alarmOf(id), `Loan ${id} needs a ${nameOf(step)}, and it does not get through.`);
    if (loan.retryAt <= seconds()) await this.#act(loan, snapshot.ledger);
  }

  async #act(loan: Loan, ledger: number) {
    const { id } = loan;
    const now = this.#look(this.#store.loan(id), await this.#chain.account(loan.address), ledger);
    if (now.do === "wait" || now.do === "hold" || now.do === "end") return;
    try {
      const send = await this.#start(this.#store.loan(id), now);
      if (send) await this.#outbox.deliver(send, { isFirst: true });
    } catch (error) {
      this.#log("step.failed", { loan: id, step: now.do, reason: reasonOf(error) });
      this.#backOff(loan);
    }
  }

  #look(loan: Loan, account: LedgerAccount | undefined, ledger: number): Step {
    if (loan.kind === "invoice") return this.#lookAtInvoice(loan, account, ledger);
    if (account && account.sponsoredEntries > 0) {
      const frozen = isFrozen(loan, account);
      if (frozen && loan.frozenAt === undefined) loan.frozenAt = Math.floor(seconds());
      if (!frozen) loan.frozenAt = undefined;
      loan.state = frozen ? "frozen" : "waiting";
      const saved = this.#store.loan(loan.id);
      if (saved.state !== loan.state || saved.frozenAt !== loan.frozenAt) {
        this.#store.change(loan.id, { state: loan.state, frozenAt: loan.frozenAt });
      }
    }
    return decide(loan, this.#store.permits(loan.id), { account, ledger, now: seconds() });
  }

  #lookAtInvoice(loan: Loan, account: LedgerAccount | undefined, ledger: number): Step {
    const invoice = this.#store.invoice(loan.id);
    if (account && invoice.endedAt === undefined) {
      const balance = account.usdc?.balance ?? 0n;
      // Without its USDC line it is over. We did not do that, so its payee closed it.
      if (!account.usdc) invoice.endedAt = Math.floor(seconds());
      else if (balance > toUnits(invoice.received)) invoice.received = fromUnits(balance);
      const { endedAt, received } = invoice;
      this.#store.changeInvoice(loan.id, { endedAt, received });
    }
    const view = { account, ledger, now: seconds() };
    return decideInvoice(loan, invoice, this.#store.permits(loan.id), view);
  }

  /** Saves the next send. Returns nothing when the sponsor cannot do it now. */
  async #start(loan: Loan, step: Moving): Promise<Send | undefined> {
    if (step.do === "use") {
      const { kind } = step.permit;
      if (kind === "repay" && !(await this.#canSend(loan.terms.xlmReceived, loan.terms.fee)))
        return undefined;
      if (kind === "handover" && !(await this.#canSend(HANDOVER_XLM, "0"))) return undefined;
      if (kind === "settle") {
        const { payee, amount } = this.#store.invoice(loan.id);
        // The permit would be used up without paying, so the money waits here until its payee can take it.
        if (!canTake(await this.#chain.account(payee), amount)) return undefined;
      }
      return this.#outbox.addPermit(loan, step.permit);
    }
    if (this.#outbox.isSponsorBusy()) return undefined;
    const { address, id } = loan;
    const amount = fromUnits(step.amount);
    const payment = Operation.payment({ destination: address, asset: this.#config.network.usdc, amount });
    // Recorded with the payment, so it is never paid twice and never taken for a deposit.
    return this.#outbox.addOwn(loan, "topup", [payment], () => this.#store.change(id, { toppedUp: true }));
  }

  /** A permit fails for good when the sponsor cannot do its part, so that is checked first. */
  async #canSend(xlm: string, fee: string): Promise<boolean> {
    const sponsor = await this.#readSponsor();
    const ready =
      sponsor?.usdc?.authorized === true &&
      sponsor.usdc.room >= toUnits(fee) &&
      sponsor.spendableXlm >= toUnits(xlm) + FEE_ROOM;
    if (ready) this.#store.clear("sponsor");
    else
      this.#alarm(
        "sponsor",
        "The sponsor account cannot settle deposits: too little XLM, or a USDC line that is full or blocked.",
      );
    return ready;
  }

  async #refund(id: number) {
    const loan = this.#store.loan(id);
    if (!loan.refund || this.#pendingFor(id) || loan.retryAt > seconds() || this.#outbox.isSponsorBusy())
      return;
    const asset = Asset.native();
    const amount = loan.refund;
    const operation =
      loan.kind === "invoice"
        ? Operation.payment({ destination: this.#store.invoice(id).payee, asset, amount })
        : Operation.createClaimableBalance({ asset, amount, claimants: [new Claimant(loan.address)] });
    await this.#outbox.deliver(await this.#outbox.addOwn(loan, "refund", [operation]), { isFirst: true });
  }

  /** What each result means for its loan. Runs inside the transaction that saves the result. */
  readonly #onFinished: OnFinished = (send, result, xlmReceived) => {
    const loan = this.#store.loan(send.loanId);
    this.#balances.delete(loan.address);
    this.#store.clear(alarmOf(loan.id));
    if (result === "applied") return this.#onApplied(loan, send, xlmReceived);
    if (send.kind === "open" || send.kind === "restore") return this.#store.end(loan.id, "not_opened");
    if (send.kind === "topup") this.#store.change(loan.id, { toppedUp: false });
    // A freeze fails when a deposit came first. That deposit is settled next, so there is nothing to wait for.
    if ((send.kind === "freeze" || send.kind === "expire") && result === "failed") return;
    if (result === "dead") return this.#backOff(loan);
    // Its payee closed the invoice at the same moment. If it was something else, the next permit is there.
    if (send.kind === "settle")
      return this.#store.change(loan.id, { retryAt: Math.ceil(seconds() + this.#ticks(1)) });
    this.#store.change(loan.id, {
      burned: loan.burned + (send.kind === "repay" ? 1 : 0),
      retryAt: Math.ceil(seconds() + this.#ticks(BURN_TICKS)),
    });
    this.#alarm(
      `failed:${send.id}`,
      `A ${send.kind} for loan ${loan.id} failed on the ledger: ${send.hash}.`,
    );
  };

  #onApplied(loan: Loan, { kind, hash }: Send, xlmReceived: bigint) {
    const { address, id } = loan;
    const record = (event: Parameters<Store["addEvent"]>[1]) => this.#store.addEvent(address, event, hash);
    this.#store.change(id, { attempts: 0, retryAt: 0 });
    switch (kind) {
      case "open":
        this.#store.change(id, { state: "waiting" });
        return loan.kind === "invoice" ? undefined : record("address.opened");
      case "settle": {
        const endedAt = Math.floor(seconds());
        return this.#store.changeInvoice(id, { hash, endedAt, received: this.#store.invoice(id).amount });
      }
      case "expire":
      case "bury":
        this.#end(loan, "closed");
        if (xlmReceived >= DUST) this.#store.change(id, { refund: fromUnits(xlmReceived) });
        return;
      case "restore": {
        const old = this.#store.loanOf(address);
        if (old && old.id !== id) this.#end(old, "replaced");
        this.#store.change(id, { state: "waiting" });
        return record("address.restored");
      }
      case "repay":
      case "handover":
        this.#end(loan, "active");
        return record("address.activated");
      case "freeze":
        this.#store.change(id, { state: "frozen", frozenAt: Math.floor(seconds()) });
        return record("address.frozen");
      case "close": {
        this.#end(loan, "closed");
        const tooMuch = xlmReceived > toUnits(loan.terms.maxLeftXlm);
        if (tooMuch) this.#store.change(id, { refund: fromUnits(xlmReceived) });
        return record("address.closed");
      }
      case "refund":
        return this.#store.change(id, { refund: undefined });
      case "topup":
        return;
    }
  }

  #end(loan: Loan, state: "active" | "closed" | "replaced") {
    this.#store.end(loan.id, state);
    if (loan.kind === "invoice" && this.#store.invoice(loan.id).endedAt === undefined)
      this.#store.changeInvoice(loan.id, { endedAt: Math.floor(seconds()) });
    this.#store.clear(alarmOf(loan.id));
    this.#balances.delete(loan.address);
    this.#missing.forget(loan.address);
    this.#log(`loan.${state}`, { loan: loan.id, address: short(loan.address) });
  }

  /** Addresses we cover without a record of them. It means that the database is older than the ledger. */
  #findStrangers({ accounts }: Snapshot) {
    const unknown = [...accounts.keys()].filter((address) => !this.#store.loanOf(address));
    if (unknown.length === 0) return this.#store.clear("strangers");
    this.#alarm(
      "strangers",
      `The ledger shows ${unknown.length} covered addresses that are not in the database.`,
    );
  }

  async #deliverFor(loanId: number) {
    const send = this.#pendingFor(loanId);
    if (send) await this.#outbox.deliver(send);
  }
  #pendingFor(loanId: number): Send | undefined {
    return this.#store.pendingSends().find((send) => send.loanId === loanId);
  }

  #ticks(count: number): number {
    return (count * this.#config.tickMs) / 1000;
  }

  #backOff({ id, attempts }: Loan) {
    const wait = Math.min(MAX_WAIT_SECONDS, this.#ticks(1) * 2 ** Math.min(attempts, 12));
    this.#store.change(id, { attempts: attempts + 1, retryAt: Math.ceil(seconds() + wait) });
  }

  #alarm(key: string, message: string) {
    if (this.#store.raise(key, message, Math.floor(seconds()))) this.#log("alarm", { key, message });
  }

  async #readSponsor(): Promise<LedgerAccount | undefined> {
    this.#gate.sponsor = await this.#chain.account(this.#config.sponsor.publicKey());
    this.#sponsorAt = seconds();
    // Openings stop at the floor. This says it while there is still time to add some.
    const spare = this.#gate.sponsor?.spendableXlm ?? 0n;
    if (spare >= toUnits(this.#config.xlmFloor) * 2n) this.#store.clear("treasury");
    else this.#alarm("treasury", `The sponsor has ${fromUnits(spare)} XLM to spare. Add some.`);
    return this.#gate.sponsor;
  }

  async #balancesOf(address: string): Promise<LedgerAccount | undefined> {
    const covered = this.#snapshot?.accounts.get(address);
    if (covered && this.#store.loanOf(address)?.state !== "active") return covered;
    const saved = this.#balances.get(address);
    if (saved && seconds() - saved.at < BALANCE_LASTS) return saved.account;
    const account = await this.#chain.account(address).catch((cause: unknown) => {
      throw new BowrnError("unavailable", { cause });
    });
    keepSmall(this.#balances, MAX_BALANCES);
    this.#balances.set(address, { account, at: seconds() });
    return account;
  }

  #remember(prepared: Prepared, ledger: number) {
    for (const [id, { offer }] of this.#offers)
      if (ledgerOfBase(offer.base) <= ledger) this.#offers.delete(id);
    keepSmall(this.#offers, MAX_OFFERS);
    this.#offers.set(prepared.offer.id, prepared);
  }

  #isCurrent(): boolean {
    return this.#snapshot !== undefined && seconds() - this.#snapshot.at < LEDGER_LASTS;
  }
  #requireCurrent() {
    if (!this.#isCurrent()) throw new BowrnError("unavailable", { detail: "the ledger cannot be read" });
  }

  /** One job at a time, because the jobs share the sponsor's money and its sequence number. */
  #inTurn<T>(job: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(job, job);
    this.#queue = result.catch(() => undefined);
    return result;
  }
}

/** Whether the payee signed for exactly this opening. */
function isApproved(opening: Transaction, payee: string, approval: string): boolean {
  const signature = Buffer.from(approval, "base64");
  return signature.length === 64 && Keypair.fromPublicKey(payee).verify(approvalOf(opening), signature);
}

const nameOf = (step: Moving) => (step.do === "use" ? step.permit.kind : step.do);
const alarmOf = (loanId: number) => `loan:${loanId}`;
const seconds = () => Date.now() / 1000;
const iso = (time: number) => new Date(time * 1000).toISOString();

/** Drops the oldest entries, so a stream of requests cannot fill the memory. */
function keepSmall(map: Map<string, unknown>, limit: number) {
  for (const key of map.keys()) {
    if (map.size < limit) return;
    map.delete(key);
  }
}
