# bowrn

**bowrn is a USDC wallet on Stellar that is born open.**

A new Stellar address cannot hold USDC. The network asks for a 1.5 XLM reserve first, so a withdrawal to a fresh address is refused. bowrn covers that reserve when the address opens, and the first 0.25 USDC to arrive pays the opening fee.

![Three screens of the wallet. The address opens, waits for its first deposit, then holds 4.75 USDC.](.github/wallet.png)

**Status:** a beta on the Stellar testnet, December 2026. It is not deployed yet and has not been audited.

## How it works

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Open: The Opening
    Open --> Yours: The First Deposit
    Open --> Paused: 30 days unused
    Paused --> Open: the owner restores it
    Paused --> [*]: The Return
```

1. **The Opening.** bowrn creates the address with its reserve covered. The address holds no XLM and accepts USDC at once.
2. **The First Deposit.** 0.25 USDC pays the fee, 1.6 XLM arrives and the address takes over its own reserve. All of it is one transaction, so it happens whole or not at all.
3. **The Return.** An address nobody uses for 30 days is paused. A day later it closes, and the reserve goes back to bowrn. The owner owes nothing. Up to 0.25 USDC and 1 XLM left inside go to bowrn.

The three steps on the Stellar testnet:

| Step              | Transaction                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The Opening       | [`89579337…cea2241f`](https://stellar.expert/explorer/testnet/tx/895793375e90a1b7bae7be9d2625b6c52c16482bb1af36c8e0d416fbcea2241f) |
| The First Deposit | [`ad95fc07…4509c9cf`](https://stellar.expert/explorer/testnet/tx/ad95fc079cd2c546ebae236aef52a1f8b75d1ab676b7769de536b7c64509c9cf) |
| The Return        | [`a59786e0…a3aae562`](https://stellar.expert/explorer/testnet/tx/a59786e00b03b40c78059e17ffd8ab2e83c7b8b74c08bd66377cddb2a3aae562) |

The Return is from a second address, which waited one minute before its pause. The full 30 days have never run.

## Built on Stellar

There is no smart contract. When an address opens, its owner signs eight transactions in advance. They are the permits: each one can only settle the first deposit, pause the address or close it. The ledger enforces when they may be used.

| Stellar feature                      | What it does here                                                  | Code                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Sponsored reserves                   | cover the 1.5 XLM, and hand it over once the fee is paid           | [opening.ts](packages/sdk/src/opening.ts), [permits.ts](packages/sdk/src/permits.ts) |
| Minimum sequence number, and its age | hold a pause or a closing back until the address has been unused   | [permits.ts](packages/sdk/src/permits.ts)                                            |
| Bump sequence                        | ends every permit when the first deposit settles                   | [permits.ts](packages/sdk/src/permits.ts)                                            |
| Ledger bounds                        | refuse an opening that would land too late for its permits to work | [opening.ts](packages/sdk/src/opening.ts)                                            |
| Trustline limit                      | pauses an address, so a late deposit is refused instead of lost    | [permits.ts](packages/sdk/src/permits.ts)                                            |
| Memo required (SEP-29)               | stops a payment without a memo to an address that asks for one     | [payment.ts](packages/sdk/src/payment.ts)                                            |

## Who can do what

- **The owner's key** signs everything that leaves the address. The service never receives it.
- **The service** holds the permits. Before the first deposit they can take 0.25 USDC at most, and after it none of them works. An unused address with more than 1 XLM stays open. That last rule is the service's own, and the ledger does not enforce it.
- **The SDK** builds the opening and the permits itself. If the service sends anything else, or worse terms than agreed, it signs nothing.
- **The website** is the weak point. A hacked page could ask an owner to sign a payment. A strict content policy and a [way to take the page down](deploy/README.md) limit that.

Every transaction of the service is saved before it is sent. The tests kill it at three moments of each kind of transaction, and the owner's money and the reserve come out right every time.

## Use it from a program

```js
import { Bowrn } from "@bowrn/sdk";
import { fileSigner } from "@bowrn/sdk/node";

const bowrn = new Bowrn({ url, sponsor });
const signer = await fileSigner("./agent.key");

const account = await bowrn.open({ signer, limits });
await account.waitUntilActive();
await account.pay({ to, amount: "1.00" });
```

[bowrn.md](apps/web/content/bowrn.md) is the whole documentation in one file, written to be handed to a coding agent. The website fills in its addresses and serves it at `/bowrn.md`. The SDK is not on npm yet, so the website serves the package too.

## Run it

You need Node 22.18 or newer. After cloning:

```bash
npm ci
```

Start the service on the testnet with [apps/api/README.md](apps/api/README.md), with `BOWRN_WEB_ORIGIN=http://localhost:5173` and `BOWRN_MAX_COST=off` in its settings. Then copy `apps/web/.env.example` to `apps/web/.env.local`, fill in the sponsor's address, and start the website:

```bash
npm run dev -w apps/web
```

Open `http://localhost:5173/app`. Without a Privy app id the wallet asks for no email and keeps a throwaway key in the browser.

| Folder         | What it is                                           |
| -------------- | ---------------------------------------------------- |
| `packages/sdk` | The TypeScript SDK. It checks everything it signs.   |
| `apps/api`     | The service that covers reserves and gets them back. |
| `apps/web`     | The website, the wallet and the documentation.       |
| `deploy`       | How it runs on a server, and what to do in trouble.  |

## Check it

```bash
npm run verify
```

It runs the linter, the types, 180 tests, a search for unused and copied code, and the build. The commands below use the real testnet or a real browser and are separate:

| Command                    | What it does                                        |
| -------------------------- | --------------------------------------------------- |
| `npm run test:screens`     | every page in Chrome, at four widths                |
| `npm run test:testnet`     | the SDK, killed and restarted                       |
| `npm run test:testnet:api` | the service, its database lost                      |
| `npm run test:testnet:web` | the wallet: open, deposit, pay                      |
| `npm run test:quickstart`  | the quickstart, word for word, from an empty folder |

Before you commit, turn on the check that refuses keys, environment files and databases:

```bash
git config core.hooksPath .githooks
```

## Not done yet

- Email sign-in and key export through Privy are written, but have never run with a real Privy app.
- No withdrawal from a real exchange has been tried.
- Nothing has run on mainnet. The service refuses to start there without sign-in, encrypted backups and a monitor.
- A licence has not been chosen.
