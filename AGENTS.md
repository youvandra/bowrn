# bowrn, for coding agents

How to run bowrn, check what it claims, and change it. The [README](README.md) explains the product. If you want to use bowrn from a program of your own, read [bowrn.md](https://bowrn.youvan.dev/bowrn.md) instead.

## What it is

bowrn is a USDC wallet on Stellar, with a TypeScript SDK and a Node service. A new Stellar address cannot hold USDC until 1.5 XLM is locked for it. bowrn locks that XLM. The first deposit pays 0.25 USDC for it. If no deposit comes, the address closes and the XLM goes back to bowrn, because its owner signed that ending before the address opened.

- It runs on the Stellar **testnet** only. No real money is involved, and it has not been audited.
- There is **no smart contract**, so there is no contract ID to look for. Everything is made of classic Stellar transactions. [On the ledger](#check-it-on-the-ledger) lists some to verify.

## Set up

You need Node 22.18 or newer and an internet connection. There are no keys, accounts or environment files to prepare.

```bash
git clone https://github.com/youvandra/bowrn && cd bowrn
npm ci
```

Run every command below from the root of the repository.

## See it work without a browser

```bash
npm run test:testnet:api
```

It takes about three minutes. It creates its own throwaway accounts, starts the real service and uses the real testnet, with seconds in place of the 30 days. It opens three addresses and brings each one to a different end:

1. One gets a deposit. The service is killed and its database deleted at that moment, and it goes on from an encrypted copy. It then asks for three payments, each at an address of its own: one is paid, one is paid short and taken as it is, and one is never paid.
2. One is never used, so it is paused and closed.
3. One holds XLM of its own, so it is handed to its owner.

It worked if you see nine lines that start with `PASS` and the exit code is 0. The brackets hold a transaction hash that you can look up:

```text
PASS three addresses open [G…]
PASS a deposit pays the fee, after the database is lost and restored [hash]
PASS an invoice that is paid goes on to its payee [hash]
PASS an invoice that is paid short is taken by its payee [hash]
PASS an invoice that is never paid closes [G…]
PASS an address with XLM of its own is handed over whole [hash]
PASS an unused address is paused and closed [hash]
PASS the sponsor covers nobody any more [num_sponsoring 0]
PASS no alarm is left and it stops cleanly [exit 0]
```

Lines with `request.failed` between them are normal. See [Messages that are not errors](#messages-that-are-not-errors).

## See it work in a browser

The website is live at https://bowrn.youvan.dev/app. To run the same on this computer:

```bash
npm run demo
```

This command keeps running, so start it in the background. It is ready when it prints `bowrn runs at http://localhost:5180`, after about half a minute the first time. It uses the ports 5180 and 4110.

1. Open http://localhost:5180/app (or the live website) and press **Start**.
2. Press **Agree & Open**. After about ten seconds the page shows `0.00 USDC`. The address is open and holds 0 XLM.
3. Press **Get 5 Test USDC**. After about 15 seconds the balance is `4.75 USDC`: 5 arrived and 0.25 paid the opening fee. The address now holds 1.6 XLM.
4. To pay, press **Send**. Any testnet address that accepts USDC works. The first start of the demo prints one, after the word `faucet`.
5. To ask for money, press **Request**, then **New Request**. The link of the request opens a page where **Pay 5.00 Test USDC** pays it.

Stop it with Ctrl+C or SIGTERM. Its keys and database are in `data/demo`, which git ignores.

## All checks

| Command                    | Shows                                                          | Needs           | Takes      |
| -------------------------- | -------------------------------------------------------------- | --------------- | ---------- |
| `npm run verify`           | linter, types, 310 tests, unused and copied code, build        | nothing         | 1 to 2 min |
| `npm run test:testnet:api` | the service: open, deposit, pause, close, hand over            | testnet         | 3 min      |
| `npm run test:testnet`     | the SDK: killed twice, one payment; paused, restored, reopened | testnet         | 2 min      |
| `npm run test:testnet:web` | the wallet by clicking: open, deposit, pay, import, request    | testnet, Chrome | 2 min      |
| `npm run test:quickstart`  | the quickstart of the docs, word for word, in an empty folder  | testnet, Chrome | 2 min      |
| `npm run test:screens`     | 484 browser tests with a stand-in service, at four widths      | Chrome          | 2 to 4 min |

- Chrome means Google Chrome, installed on this computer. `npx playwright install chrome` installs it.
- Run `test:screens` on its own. Beside other heavy work, some of its tests can run out of time.
- `test:testnet:cctp` and `test:testnet:bridge` move USDC from Base Sepolia. They need an address that you fund by hand with test ETH and test USDC, so they cannot run unattended.
- One file of tests: `npx vitest run apps/api/test/crash.test.ts`.

## Check it on the ledger

These are classic transactions on Stellar's testnet. The first two come from the live website. The Return comes from a test address that waited one minute in place of 30 days.

| Step              | Hash                                                               | What its operations do                                                                    |
| ----------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| The Opening       | `35d0d0e3abd9237f4ba24f0760dcfb826e6ba49d78a5fb054e1390f4295f6907` | create an address with 0 XLM, turn on USDC, both with a reserve that bowrn covers         |
| The First Deposit | `b8292899e396334b018367604f897c64859caad8e7c7d8f12cc52782cd966fea` | pay 0.25 USDC to bowrn and 1.6 XLM to the owner, end the sponsorship, cancel every permit |
| The Return        | `a59786e00b03b40c78059e17ffd8ab2e83c7b8b74c08bd66377cddb2a3aae562` | pay out the 0.25 USDC left inside, turn off USDC, merge the address into bowrn's account  |

```bash
curl -s https://horizon-testnet.stellar.org/transactions/35d0d0e3abd9237f4ba24f0760dcfb826e6ba49d78a5fb054e1390f4295f6907/operations
```

The live service answers too. `reserves` counts the addresses it covers now, and those that carry themselves or were closed:

```bash
curl -s https://bowrn.youvan.dev/api/v1/status
```

`closed` counts the addresses of requests that ended. No unused address has closed there yet, because that takes 30 days and the live service is only days old.

## Where each claim is in the code

| Claim                                                            | Code                                   | Test                               |
| ---------------------------------------------------------------- | -------------------------------------- | ---------------------------------- |
| The owner signs ten permits before the address opens             | `packages/sdk/src/permits.ts`          | `packages/sdk/test/open.test.ts`   |
| The SDK signs only what it built itself, within the agreed terms | `packages/sdk/src/offer.ts`            | `packages/sdk/test/offer.test.ts`  |
| The first deposit pays once, and then no permit works            | `apps/api/src/decide.ts`               | `apps/api/test/used.test.ts`       |
| An unused address is paused, closed, and can be opened again     | `apps/api/src/decide.ts`               | `apps/api/test/unused.test.ts`     |
| Killed at 36 points, nothing is paid twice or lost               | `apps/api/src/outbox.ts`               | `crash.test.ts`, `invoice.test.ts` |
| A payment is saved first, and only the same one is sent again    | `packages/sdk/src/settle.ts`           | `packages/sdk/test/pay.test.ts`    |
| A request takes its exact amount, once, and passes it on         | `packages/sdk/src/invoice.ts`          | `apps/api/test/invoice.test.ts`    |
| Limits on openings and test money                                | `apps/api/src/limiter.ts`, `access.ts` | `apps/api/test/access.test.ts`     |
| USDC from Base Sepolia can be the first deposit                  | `apps/api/src/bridge.ts`               | `apps/api/test/bridge.test.ts`     |

## Messages that are not errors

- `request.failed` with `the address is opening` (HTTP 503): the opening is on its way, and the caller asks again. It ends with the address open.
- `request.failed` on `GET /readyz` with `The ledger was not read recently`: the service started a moment ago.
- A 404 for an address on Horizon or on the service: this address does not exist yet, which is how every new address begins.

## If something fails

- **`rate_limited`**: one network address gets 10 openings and 5 test payments a day on the live website. The answer says when it works again. The local demo and the testnet tests use services of their own.
- **The demo does not start**: another program uses port 5180 or 4110. If Stellar has reset its testnet, delete `data/demo` and start again.
- **`could not buy test USDC` or a friendbot error**: Stellar's testnet or its faucet is busy. Wait a minute and run the command again.
- **`Chromium distribution 'chrome' is not found`**: install Google Chrome, as above.

## Not finished

- It runs on the testnet only, and nobody outside the project has audited it or uses it yet.
- The full 30 days have never run. The endings are tested with seconds or a minute.
- Email sign-in through Privy is written, but has never run with a real Privy app. The live wallet keeps a throwaway key in the browser.
- No withdrawal from a real exchange has been tried, to an address or to a request.
- The rule that an unused address with more than 1 XLM goes to its owner is kept by the service. The ledger does not enforce it.

## Change it

| Folder         | What it is                                                         |
| -------------- | ------------------------------------------------------------------ |
| `packages/sdk` | the SDK: [README](packages/sdk/README.md)                          |
| `apps/api`     | the service, with SQLite: [README](apps/api/README.md)             |
| `apps/web`     | the website, the wallet and the docs: [README](apps/web/README.md) |
| `deploy`       | how it runs on a server: [README](deploy/README.md)                |

- `npm run verify` has to pass. `npm run format` fixes the style.
- The transactions in `opening.ts` and `permits.ts` are the protocol. If they change, raise `PERMIT_VERSION`, and `INVOICE_VERSION` for `invoice.ts`, because permits that were signed before stay valid.
- Save a transaction before it is sent, and never build a second one while the first can still arrive.
- Never print, commit or delete the files in `data/`. They hold keys and signed permits.
- Turn on the check for secrets before you commit: `git config core.hooksPath .githooks`.
- Commit messages are short: `fix: tables on phones`.
