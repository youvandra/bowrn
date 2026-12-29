# bowrn

[![verify](https://github.com/youvandra/bowrn/actions/workflows/verify.yml/badge.svg)](https://github.com/youvandra/bowrn/actions/workflows/verify.yml)

**bowrn is a USDC wallet on Stellar that is born open.**

A new Stellar address cannot hold USDC. The network asks for a 1.5 XLM reserve first, so a withdrawal to a fresh address is refused. bowrn covers that reserve when the address opens, and the first 0.25 USDC to arrive pays the opening fee.

**What is new is the way back.** Stellar already lets an account cover the reserve of another. But if that user never returns, the XLM stays locked, and whoever paid cannot get it out alone. In bowrn the owner signs both endings before the address opens: one for the first deposit, and one for 30 days without it. So an address can be open before any money is on its way, and **the reserve still comes back by itself**.

![Three screens of the wallet. The address opens, waits for its first deposit, then holds 4.75 USDC.](.github/wallet.png)

**Try it at [bowrn.youvan.dev](https://bowrn.youvan.dev/app).** It runs on the Stellar testnet with free test USDC. It asks for no account, no extension and no XLM. Opening an address, receiving 5 USDC and paying took 36 seconds on a phone-sized screen.

**See it first:** a [55-second video](https://www.youtube.com/watch?v=S0r7Hgwd9A8) and an [11-page deck](https://drive.google.com/file/d/1wHFKsTdT6Y_fjk2j22A02VvcGddBmth9/view).

**Status:** a beta on the Stellar testnet, December 2026. It has not been audited, and [some things are not done yet](#not-done-yet).

## Check it on the ledger

bowrn has no smart contract, so there is no contract ID. Its three steps are classic Stellar transactions:

| Step              | What happened                                                           | Transaction                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| The Opening       | an address accepts USDC and holds 0 XLM                                 | [`35d0d0e3…295f6907`](https://stellar.expert/explorer/testnet/tx/35d0d0e3abd9237f4ba24f0760dcfb826e6ba49d78a5fb054e1390f4295f6907) |
| The First Deposit | bowrn gets 0.25 USDC, the owner gets 1.6 XLM, and every permit is ended | [`b8292899…cd966fea`](https://stellar.expert/explorer/testnet/tx/b8292899e396334b018367604f897c64859caad8e7c7d8f12cc52782cd966fea) |
| The Return        | an unused address closes, and the reserve goes back                     | [`a59786e0…a3aae562`](https://stellar.expert/explorer/testnet/tx/a59786e00b03b40c78059e17ffd8ab2e83c7b8b74c08bd66377cddb2a3aae562) |

The first two were made on the live website. The Return is from a test address, which waited one minute before its pause. The full 30 days have never run. [Every opening of the live service](https://stellar.expert/explorer/testnet/account/GCEBZD4MZE53FXBOCW5IL4M2M44O6V45HJWG62CSPG67SILXNNH6W3IP) is on the page of its sponsor account.

To see all three happen now, run `npm ci` and `npm run test:testnet:api`. It takes about three minutes, needs no keys and no browser, and prints the hash of each ending.

## Who it is for

- **Wallets and payout apps** that pay people in USDC. Drips Wave, which rewards open-source contributors on Stellar, has to ask them to [hold XLM and turn on USDC first](https://docs.drips.network/wave/withdrawing-rewards/). An app that covers the reserve locks 1,500 XLM for 1,000 users, also for those who never come back. bowrn returns it without asking them for anything.
- **People who move USDC from an exchange to their own Stellar address.** Today they buy XLM first. MetaMask made Stellar a default network this year, and its guide asks for [1 XLM for the address and 0.5 XLM for USDC](https://support.metamask.io/configure/networks/stellar/) before a new address can receive it.
- **Programs and agents** that need an address of their own to receive and pay USDC. The SDK opens one in a single call.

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
3. **The Return.** An address nobody uses for 30 days is paused. A day later it closes, and the reserve goes back to bowrn. The owner owes nothing. Up to 0.25 USDC and 1 XLM left inside go to bowrn. An address with more than 1 XLM is handed to its owner in its place.

**USDC from another chain can be the first deposit.** In the wallet, choose **Receive** and then **From Base**. We tried it on the live website with a new address that held 0 XLM. 2 USDC [left Base Sepolia](https://sepolia.basescan.org/tx/0xc47136c705d9e52041910bab8ca6c3d619c69ede945570e0720291c1bc897668) through Circle's CCTP and [arrived on Stellar](https://stellar.expert/explorer/testnet/tx/0c76b59ac30c9a91cd372e58e121b927510b001f93ed6dd30235f4c5d546bcee) 9 seconds later. After 10 more seconds the address was active with 1.6 XLM. A program signed that transfer. We then made one by hand with OKX Wallet, to an address that was already active: 2 USDC [left](https://sepolia.basescan.org/tx/0x28f65d9ec91b14fb9c89634c73ad8797f9d3b31cc7ec38d96772ca28111708cb) and [arrived](https://stellar.expert/explorer/testnet/tx/5f2133f54f738615095f59aa385888b5964c2ed5ef761cbf0a23363348ad7dc1) 12 seconds later. The service pays the network for the arrival, because a new address cannot. [bridge.ts](apps/api/src/bridge.ts) does this, and [cctp.ts](packages/sdk/e2e/cctp.ts) shows the same in one program without the service.

**A request is an address for one payment.** Choose **Request** in the wallet, write the amount and share the link. bowrn opens an address that takes this much and no more. The payer needs no memo, and a second payment is refused by Stellar. The whole amount goes on to your own address by itself. If nobody pays, the address closes and its reserve comes back, the same way as above. When only a part arrives, you wait for the rest or take what is there, which works without the bowrn service too. [invoice.ts](packages/sdk/src/invoice.ts) builds it, and [the documentation](apps/web/content/bowrn.md#invoices) says what to watch for.

## Architecture

The SDK runs where the owner's key is. The service covers the reserve and gets it back. Stellar holds the money and enforces the rules.

```mermaid
flowchart TB
    owner["<b>Wallet, app or agent</b><br/>runs the bowrn SDK<br/>holds the owner's key"]
    base["<b>Base Sepolia</b>"]
    circle["<b>Circle CCTP</b>"]
    service["<b>bowrn service</b><br/>keeps the permits in SQLite"]
    stellar["<b>Stellar</b><br/>holds the owner's address"]

    owner -->|payments| stellar
    owner -->|signatures| service
    owner -.->|USDC leaves| base
    base -.-> circle
    circle -.->|signed message| service
    service -->|opens, settles, closes| stellar
    service -.->|finishes transfers from Base| stellar
```

The SDK builds the opening and the permits, signs them and sends the service the signatures. The service saves them and sends the opening. It then reads the ledger every five seconds, and sends the permit that fits what happened. An active address no longer needs the service, because its payments go from the SDK straight to Stellar.

USDC from Base takes the dotted path. The owner's Ethereum wallet hands it to Circle's contract on Base Sepolia. Circle signs a message that names the receiver, and the service delivers that message to Stellar. bowrn never holds the USDC.

## Built on Stellar

When an address opens, its owner signs ten transactions in advance. They are the permits: each one can only settle the first deposit, pause the address, close it, or hand it to its owner. The ledger enforces when they may be used.

| Stellar feature                      | What it does here                                                  | Code                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Sponsored reserves                   | cover the 1.5 XLM, and hand it over once the fee is paid           | [opening.ts](packages/sdk/src/opening.ts), [permits.ts](packages/sdk/src/permits.ts) |
| Minimum sequence number, and its age | hold a pause or a closing back until the address has been unused   | [permits.ts](packages/sdk/src/permits.ts)                                            |
| Bump sequence                        | ends every permit once the address carries its own reserve         | [permits.ts](packages/sdk/src/permits.ts)                                            |
| Ledger bounds                        | refuse an opening that would land too late for its permits to work | [opening.ts](packages/sdk/src/opening.ts)                                            |
| Trustline limit                      | pauses an address, so a late deposit is refused instead of lost    | [permits.ts](packages/sdk/src/permits.ts)                                            |
|                                      | keeps a request at its exact amount                                | [invoice.ts](packages/sdk/src/invoice.ts)                                            |
| Fee-bump transactions                | let the owner close a request whose address holds no XLM           | [invoice.ts](packages/sdk/src/invoice.ts)                                            |
| Memo required (SEP-29)               | stops a payment without a memo to an address that asks for one     | [payment.ts](packages/sdk/src/payment.ts)                                            |

## What exists already

Paying reserves for new users is not new. What bowrn adds is an address that is open before any money is on its way, a key that only the owner holds, and a way back for the reserve in every ending.

| Product                                                                                           | What it does                                                                                         | What is different here                                                             |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [LOBSTR](https://lobstr.freshdesk.com/support/solutions/articles/151000016655)                    | sponsored the reserve for a first MoneyGram deposit, and took it back once the user held enough XLM  | the first deposit itself brings the XLM, and an unused address closes by itself    |
| [Rozo](https://docs.rozo.ai/integration/api-doc/bridge-api/stellar-exchange-deposits-withdrawals) | gives a smart account a classic address for exchange deposits, operates it and forwards what arrives | the owner holds the key of the receiving address, and nothing is forwarded         |
| [Cavos Reserve](https://www.npmjs.com/package/@cavos/reserve)                                     | creates an account in the transaction that funds it, since reserves of an empty one would be lost    | the address exists first, so an exchange can withdraw straight to it               |
| [Grubstake](https://github.com/tedinroc/grubstake)                                                | opens an account when a CCTP transfer from another chain arrives, paid out of that transfer          | works for any payment on Stellar, and the address can be shared before one is made |
| Stellar's sponsored reserves                                                                      | lock the sponsor's XLM until the user can afford the reserve                                         | the owner signs the way back before the address opens                              |

## Who can do what

- **The owner's key** signs everything that leaves the address. The service never receives it.
- **The service** holds the permits. Before the first deposit they can take 0.25 USDC at most, and after it none of them works. An unused address with more than 1 XLM is handed to its owner. That last rule is the service's own, and the ledger does not enforce it.
- **The SDK** builds the opening and the permits itself. If the service sends anything else, or worse terms than agreed, it signs nothing.
- **The website** is the weak point. A hacked page could ask an owner to sign a payment. A strict content policy and a [way to take the page down](deploy/README.md) limit that.

Every transaction that opens, settles or closes an address is saved before it is sent. The tests kill the service at three moments of each of the twelve transactions that open, settle and close an address or a request. The owner's money and the reserve come out right every time.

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

[bowrn.md](apps/web/content/bowrn.md) is the whole documentation in one file, written to be handed to a coding agent. The website fills in its addresses and serves it at [bowrn.youvan.dev/bowrn.md](https://bowrn.youvan.dev/bowrn.md). The SDK is not on npm yet, so the website serves the package too.

## How to run

You need Node 22.18 or newer. No account, key or environment file is needed.

```bash
npm ci
```

```bash
npm run demo
```

Open `http://localhost:5180/app` and press **Start**. The first run takes about half a minute: it creates three testnet accounts, funds them and starts the service and the website on your computer. Everything it makes is in `data/demo`, which git ignores.

Coding agents find every command, how long it takes and what it prints in [AGENTS.md](AGENTS.md).

To set up each part yourself, read [apps/api/README.md](apps/api/README.md) and [apps/web/README.md](apps/web/README.md).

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

It runs the linter, the types, 310 tests, a search for unused and copied code, and the build. GitHub runs the same on every push to `main`. The commands below use the real testnet or a real browser and are separate:

| Command                       | What it does                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run test:screens`        | every page in Chrome, at four widths                                                          |
| `npm run test:testnet`        | the SDK, killed and restarted                                                                 |
| `npm run test:testnet:api`    | the service, its database lost                                                                |
| `npm run test:testnet:web`    | the wallet: open, deposit, pay, request                                                       |
| `npm run test:testnet:cctp`   | USDC from Base Sepolia as the first deposit. It names an address that needs test ETH and USDC |
| `npm run test:testnet:bridge` | the same through the wallet and the service                                                   |
| `npm run test:quickstart`     | the quickstart, word for word, from an empty folder                                           |

Before you commit, turn on the check that refuses keys, environment files and databases:

```bash
git config core.hooksPath .githooks
```

## Not done yet

- Email sign-in and key export through Privy are written, but have never run with a real Privy app.
- The live service has no backup and no alarms, because it holds test money only. The code for both is written and tested.
- Addresses open one at a time, about six seconds each. Whoever comes at the same moment waits in line.
- No withdrawal from a real exchange has been tried, to an address or to a request.
- Anyone can send a little USDC to a request. The payer then has to send what is missing in place of the whole amount.
- USDC from another chain works from Base Sepolia only. We tried it with OKX Wallet. MetaMask and other wallets are untested.
- Nothing has run on mainnet. The service refuses to start there without sign-in, encrypted backups and a monitor.

## Licence

[MIT](LICENSE)
