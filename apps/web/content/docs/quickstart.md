# Quickstart

A program that opens its own USDC address on the Stellar testnet, receives 5 test USDC and pays 1. It needs no XLM, no account and no API key.

You need Node 22.18 or newer. Start in an empty folder.

## Install

```bash
npm install {{sdk}}
```

The package is served from this website. It is not on npm yet.

## Write the program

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

## Run it

```bash
node agent.mjs
```

It takes under a minute and ends with `confirmed` and the hash of the payment. Look the hash up on [stellar.expert](https://stellar.expert/explorer/testnet).

Run it again and the address is the same one. `open` returns an address that is already open, so a restart never opens a second.

## Next

- [Keys](/docs/keys) before you hold anything of value.
- [Payments and Retries](/docs/payments) before you pay in production code.
- [Errors](/docs/errors) for every code and what to do about it.
