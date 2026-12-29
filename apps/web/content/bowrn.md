# bowrn

You are adding bowrn to a program. bowrn is a USDC wallet on Stellar that is born open: its TypeScript SDK opens a USDC address before its owner holds any XLM. This file is the whole documentation. Everything in it is for the Stellar testnet.

## Rules

- Run the quickstart as written first. Then fit it to the program you are working on.
- Never print or commit the key file.
- When a payment is `pending`, resume it. A new payment could pay twice.
- Set `limits` yourself. Never copy them from the service's answer.
- Take the sponsor's address from this file, never from an answer of the service.
- Use only what this file describes. If something is missing here, say so.

## Quickstart

A program that opens its own USDC address on the Stellar testnet, receives 5 test USDC and pays 1. It needs no XLM, no account and no API key.

You need Node 22.18 or newer. Start in an empty folder.

### Install

```bash
npm install {{sdk}}
```

The package is served from this website. It is not on npm yet.

### Write the program

Save this as `agent.mjs`:

```js
import { Bowrn } from "@bowrn/sdk";
import { fileSigner } from "@bowrn/sdk/node";

const bowrn = new Bowrn({
  url: "{{api}}",
  sponsor: "{{sponsor}}",
});

// Creates the key the first time, then keeps using it. Keep the file out of git.
const signer = await fileSigner("./agent.key");

// The worst terms you accept. Anything worse is refused before a signature.
const limits = {
  maxFee: "0.25",
  maxLeftUsdc: "0.25",
  maxLeftXlm: "1",
  minXlmReceived: "1.6",
  minIdleSeconds: 30 * 86_400,
};

const account = await bowrn.open({ signer, limits });
console.log("open", account.address);

const deposit = await bowrn.sendTestUsdc(account.address);
await account.waitUntilActive();

const payment = await account.pay({ to: deposit.from, amount: "1.00" });
console.log(payment.status, payment.hash);
```

### Run it

```bash
node agent.mjs
```

It takes under a minute and ends with `confirmed` and the hash of the payment. Look the hash up on [stellar.expert](https://stellar.expert/explorer/testnet).

Run it again and the address is the same one. `open` returns an address that is already open, so a restart never opens a second.

## SDK

Everything the package exports for a program. There is nothing else to call.

```ts
new Bowrn({
  url: string,
  sponsor: string,
  network?: Network, // TESTNET is the default
  headers?: () => Promise<Record<string, string>>,
});

bowrn.open({ signer, limits, onSigned?, onBusy? }): Promise<Account>;    // opens the address, or returns the open one
bowrn.restore({ signer, limits, onSigned? }): Promise<Account>;          // lifts the pause on an unused address
bowrn.connect({ signer }): Promise<Account>;                             // an address opened earlier. Signs nothing
bowrn.account({ signer }): Account;                                      // the same without asking the service, for when it is down
bowrn.terms(): Promise<Terms>;
bowrn.openings(): Promise<"accepting" | "full" | "paused">;
bowrn.invoice(address): Promise<Invoice>;                                // anyone may ask. Needs no signer
bowrn.sendTestUsdc(address): Promise<{ from: string; hash: string }>; // testnet only

account.address: string;
account.status(): Promise<AddressStatus>;
account.waitUntilActive({ timeoutMs?, signal? }): Promise<AddressStatus>; // 10 minutes unless you say otherwise
account.pay({ to, amount, memo? }): Promise<Payment>;
account.checkPayment({ to, amount, memo? }): Promise<void>; // throws the reason it cannot be sent. Signs nothing
account.preparePayment({ to, amount, memo? }): Promise<{ hash: string; xdr: string; submit(): Promise<Payment> }>;
account.resumePayment(xdr): Promise<Payment>;
account.createInvoice({ amount, payWithinSeconds?, onBusy? }): Promise<Invoice>; // a week unless you say otherwise
account.invoices(): Promise<Invoice[]>;                                          // the newest first
account.closeInvoice(address): Promise<Payment>;                                 // takes what arrived, or cancels it

interface AddressStatus {
  address: string;
  state: "waiting" | "active" | "frozen" | "closed";
  usdc: string;
  xlm: string;
  depositBefore?: string; // ISO time. Missing once the address is active
  closesAfter?: string;
  events: { id: string; kind: string; hash: string; at: string }[];
}
interface Payment {
  hash: string;
  status: "confirmed" | "failed" | "pending";
  expiresAt: string;
}
interface Invoice {
  address: string; // pay this one
  payee: string;
  amount: string;
  received: string;
  state: "open" | "paid" | "taken" | "closed";
  number: number;
  createdAt: string;
  dueAt: string;
  hash?: string; // the transaction that passed the money on, once it is paid
}
interface Terms {
  fee: string;
  xlmReceived: string;
  maxLeftUsdc: string;
  maxLeftXlm: string;
  idleSeconds: number;
  graceSeconds: number;
}
```

Amounts are decimal text, such as `"8.00"`. A program passes `limits`. An app where a person reads and accepts the exact terms passes `terms` in its place.

Addresses open one at a time, about six seconds each. When others are ahead, `open` keeps its place in the line for up to three minutes and calls `onBusy`. After that it ends in `busy`, and nothing was signed.

## Concepts

What happens between a new key and an address that owns its reserve.

### The reserve

Stellar asks an address to lock 1.5 XLM before it can hold USDC: 1 for the address and 0.5 for its USDC line. An address without it refuses USDC. bowrn covers that reserve with Stellar's own [sponsored reserves](https://developers.stellar.org/docs/build/guides/transactions/sponsored-reserves). No XLM is sent to the address when it opens.

### Permits

The signer signs eleven transactions at once: the opening, and ten permits that bowrn holds.

| Permit      | How many | Works when                   | Takes at most                                          |
| ----------- | -------- | ---------------------------- | ------------------------------------------------------ |
| Opening fee | 4        | the address holds 0.25 USDC  | 0.25 USDC, and pays 1.6 XLM in the same transaction    |
| Pause       | 2        | 30 days passed without use   | nothing. The address then accepts only up to 0.25 USDC |
| Closing     | 2        | one day passed after a pause | 0.25 USDC and the XLM inside                           |
| Handover    | 2        | 30 days passed               | nothing. It adds 0.5 XLM and lifts a pause             |

The ledger enforces every condition in this table, so bowrn cannot use a permit early.

There are several of each because a permit works once, even when it fails. The order leaves a fee permit after each pause, so a deposit that lands just before a pause still counts.

After the first deposit every permit is dead. The opening fee moves the address past all of their numbers, in the same transaction. A handover does the same.

### States

| State     | Meaning                                | Next                                   |
| --------- | -------------------------------------- | -------------------------------------- |
| `waiting` | open, accepts USDC, cannot pay yet     | the first 0.25 USDC makes it `active`  |
| `active`  | holds its own reserve and pays         | stays that way                         |
| `frozen`  | 30 days without a deposit              | `restore` it, or it closes a day later |
| `closed`  | gone from the ledger, reserve returned | `open` opens the same address again    |

Smaller deposits add up. An address with 0.10 USDC waits for 0.15 more.

### XLM in an unused address

A closing permit would move all XLM in the address. So the service does not close an address that holds more than 1 XLM. It uses a handover in its place: the address carries its own reserve from then on, accepts any amount of USDC, and no permit is left. That the service chooses the handover is its own rule, and the ledger does not enforce it.

## Keys

The key stays with you. bowrn receives signatures only.

### Programs

`fileSigner` keeps the key in a file that only your user can read.

```js
import { fileSigner } from "@bowrn/sdk/node";

const signer = await fileSigner("./agent.key");
```

It creates the file once and refuses one that other users can read. Whoever has the file controls the money. Keep it out of git and back it up: nobody can recover it for you.

### Your own signer

Anything that can sign 32 bytes with the address's Ed25519 key works, such as a wallet provider or a hardware module.

```ts
interface Signer {
  address: string;
  sign(hash: Uint8Array): Promise<Uint8Array>;
}
```

The SDK checks each signature against the address before it sends anything. A wrong key ends in `bad_signature`.

### What is checked before you sign

The SDK builds all eleven transactions itself from the offer, and signs its own copies. Before that it refuses:

- terms outside your `limits`, or different from the `terms` a person accepted
- a sponsor other than the one in your code
- a starting number that does not fit the ledger, which could lock the address for good
- a closing date that does not fit the terms
- an offer for an address that is already active

## Payments and Retries

A payment can lose its answer on the way. Here is how to never pay twice.

### The short way

```js
const payment = await account.pay({
  to: "G...",
  amount: "8.00",
  memo: { type: "text", value: "order 42" },
});
```

`pay` checks the receiver, signs, sends, and waits for a final answer. It talks to Stellar directly, so it works while the bowrn service is down. After a restart, `bowrn.account({ signer })` gives you the account without asking the service. Payments made at the same time go one after another.

| Status      | Meaning             | What to do                                     |
| ----------- | ------------------- | ---------------------------------------------- |
| `confirmed` | the money arrived   | nothing                                        |
| `failed`    | it can never arrive | pay again if you still want to                 |
| `pending`   | nobody knows yet    | resume this one. A new payment could pay twice |

### The way that survives a crash

Save the signed payment before you send it.

```js
import { readFile, writeFile } from "node:fs/promises";

const saved = await readFile("payment.xdr", "utf8").catch(() => undefined);

if (saved) {
  const payment = await account.resumePayment(saved);
  console.log(payment.status, payment.hash);
} else {
  const payment = await account.preparePayment({ to: "G...", amount: "8.00" });
  await writeFile("payment.xdr", payment.xdr);
  console.log(await payment.submit());
}
```

`resumePayment` sends the same bytes again. Stellar accepts a transaction once, so repeating it is safe. A payment expires after 60 seconds, and only then can it become `failed`.

Delete the file once the status is `confirmed` or `failed`. Send one prepared payment before you prepare the next, because two prepared together share a number.

### Memos

An exchange often needs a memo to credit you. The types are `text`, `id` and `hash`. If the receiver requires one, `pay` refuses with `memo_required` before it signs.

## Invoices

An address for one payment. Whoever pays it needs no memo, because the address says what the payment is for.

```js
const invoice = await account.createInvoice({ amount: "25.00", payWithinSeconds: 7 * 86_400 });
console.log("pay", invoice.amount, "USDC to", invoice.address);

const { state, received } = await bowrn.invoice(invoice.address);
```

The account has to be `active`. The invoice costs nothing, and bowrn covers the reserve of its address until it closes. It opens like any other address, in about six seconds.

| What is paid          | What happens                                                                           |
| --------------------- | -------------------------------------------------------------------------------------- |
| the exact amount      | it goes on to your address by itself, and the invoice is `paid`                        |
| more than the amount  | Stellar refuses it, and it stays with the payer                                        |
| a second payment      | Stellar refuses it, and it stays with the payer                                        |
| less than the amount  | it waits for the rest, also after `dueAt`. `closeInvoice` takes what is there: `taken` |
| nothing until `dueAt` | the address closes, a later payment is refused, and the invoice is `closed`            |

### What to know before you use one

- **The exact amount has to arrive.** An exchange that takes its fee out of a withdrawal sends too little. Ask the payer to add the fee.
- **Anyone can send a little to it.** Then the whole amount no longer fits, and the payer has to send what is missing. `amount` less `received` is the missing part.
- **Do not send money back to the address it came from.** An exchange pays from an address that many people share. Ask the payer where to send it.
- **After `unavailable`, look before you ask again.** The invoice may still open a few seconds later, and `account.invoices()` shows it then. One that nobody was told about closes by itself.
- One address has ten open invoices at most. An open invoice counts as an open address for the [limits](#limits).

### Its key

The key of an invoice is made from a signature of your own key and the invoice's number. It is never saved or sent, and whoever has your key can make it again. A signer that gives another signature each time ends in `bad_signature`.

You sign eight permits when an invoice opens. All they can do is pay the whole amount to you, or close the address while no USDC is in it. `closeInvoice` goes straight to Stellar and uses a little of your XLM, so it works while the bowrn service is down.

## Errors

Every failure has a code, and says whether the same call can succeed later.

```js
import { BowrnError } from "@bowrn/sdk";

try {
  await bowrn.open({ signer, limits });
} catch (error) {
  if (error instanceof BowrnError && error.retryable) {
    // The same call may succeed later, without a change.
  } else {
    throw error;
  }
}
```

The SDK already repeats calls that got no answer. Branch on `code`, never on the message: messages can change.

{{errors}}

## API

The HTTP service behind the SDK. Most programs never call it directly.

The testnet service is at `{{api}}`. Bodies and answers are JSON.

| Route                         | Answer                                                                                                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/status`              | network, sponsor, whether openings are `accepting`, `full` or `paused`, and how many addresses are `covered`, `active` and `closed` |
| `GET /v1/terms`               | the current terms                                                                                                                   |
| `POST /v1/offers`             | an opening to sign                                                                                                                  |
| `POST /v1/addresses`          | takes the signatures and opens the address                                                                                          |
| `GET /v1/addresses/{address}` | state, balances and events                                                                                                          |
| `POST /v1/invoices/offers`    | an invoice to sign                                                                                                                  |
| `POST /v1/invoices`           | takes the signatures and opens the invoice                                                                                          |
| `GET /v1/invoices/{address}`  | one invoice                                                                                                                         |
| `GET /v1/payees/{address}`    | the newest invoices of an address                                                                                                   |
| `POST /v1/test-payments`      | sends 5 test USDC, or what an invoice still misses if that is less                                                                  |

```bash
curl {{api}}/v1/terms
```

Use the SDK for offers. It rebuilds and checks what the service proposes, and signing an unchecked offer can lock an address.

### Answers

Amounts are text with up to seven decimals, such as `"4.7500000"`. A balance can be up to ten seconds old. A failure has a `code` from [Errors](#errors), a `message` and a `requestId`.

An address lists its events, oldest first, each with the `hash` of its transaction:

`address.opened`, `address.activated`, `address.frozen`, `address.restored`, `address.closed`.

There are no webhooks. Ask for the address again, every two seconds at most.

### Limits

For each network address: 120 requests a minute, 40 offers an hour, 10 new addresses with invoices counted in, and 5 test payments a day. Everybody together gets 100 test payments a day. Beyond that the answer is `rate_limited`, and `error.retryAt` is the time when the same call works again.

## Testnet

Everything here runs on Stellar's test network, with USDC that is worth nothing.

|             |                                                                            |
| ----------- | -------------------------------------------------------------------------- |
| Service     | `{{api}}`                                                                  |
| Sponsor     | `{{sponsor}}`                                                              |
| USDC issuer | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`                 |
| Explorer    | [stellar.expert/explorer/testnet](https://stellar.expert/explorer/testnet) |

### Test USDC

```js
const deposit = await bowrn.sendTestUsdc(account.address);
```

It sends 5 USDC to an address that bowrn opened. They come from an ordinary address, the way an exchange sends a withdrawal. You get back the sender and the hash. Circle's own [faucet](https://faucet.circle.com) works too.

### Resets

Stellar erases the testnet from time to time, and every address with it. Open yours again afterwards.

### Mainnet

The SDK is not open to others on mainnet. The network is part of the code, so a program written today changes two lines later.

## Security

What you trust when you use bowrn, and what you do not have to.

### Enforced by the ledger

- bowrn has no key of yours. Its permits are finished transactions, and changing one breaks its signature.
- Before the first deposit, a permit can take 0.25 USDC and never more. Closing also takes the XLM inside, and works only after 30 unused days and a pause.
- After the first deposit or a handover no permit works.

### Trusted to the service

- To use the opening fee permit when a deposit arrives. If the service is down, the deposit waits in your address and you cannot pay until it is back.
- To pass a paid invoice on to you. If the service is down, `closeInvoice` takes the money without it.
- To hand an unused address with more than 1 XLM to its owner, where it could close it. See [Concepts](#xlm-in-an-unused-address).

### Trusted to others

- Horizon, Stellar's API, for reading the ledger. The SDK accepts another provider through `ledger`.
- Circle, which issues USDC and can freeze it.
- Privy, which keeps the keys of people who use the wallet with an email. The SDK does not use Privy.

### How it is tested

The suite runs against a stand-in for Stellar that loses answers and falls behind. It kills the service at three moments of each kind of transaction it sends, 36 cases in all, and expects the same end every time. On the real testnet, a program that uses the SDK is killed after opening and again while paying, and ends with one address and one payment.

### Limits

- Nobody outside the project has audited the code.
- This is a beta without a promise about uptime.
- The 30 day wait has been tested with shorter times only.

{{contact}}
