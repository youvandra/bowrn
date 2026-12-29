# The bowrn service

It covers the reserve of new addresses and gets it back: from the first deposit, or by closing an address nobody used.

- **The ledger decides.** Every transaction that opens, settles or closes an address is saved before it is sent, and settled by what the ledger shows. A crash or a lost answer changes nothing.
- **One look every five seconds** reads all covered addresses, 200 in each request.
- **Openings take turns.** They share the sponsor's sequence number, so whoever asks at the same moment waits in line.
- **Mainnet needs a sign-in.** Without Privy's settings it runs on the testnet only.

## Run it on the testnet

From the root of the repository. The keys are throwaway keys.

```bash
npm run ctl -w apps/api -- testnet-keys "$HOME/.bowrn-testnet"
```

Copy `.env.example` to a file outside the repository and fill in the addresses and paths it printed. Then create the database once, and start:

```bash
node --env-file=/path/to/your.env --conditions=bowrn-source apps/api/src/ctl.ts init
```

```bash
node --env-file=/path/to/your.env --conditions=bowrn-source apps/api/src/main.ts
```

## Who may use it

With `BOWRN_PRIVY_APP_ID` and `BOWRN_PRIVY_PUBLIC_KEY` set, each request about an address carries Privy's two tokens: `Authorization: Bearer <access token>` and `privy-id-token: <identity token>`. Turn on identity tokens in Privy's dashboard. Both values are public. The App Secret is never needed.

- An address works only for the user whose identity token lists it, and each user opens one address.
- Only invited people open an address: `bowrnctl invite <email>`. The database keeps a hash of the email. `BOWRN_OPEN_TO=everyone` lifts this.

Without them, anyone may open an address on the testnet. The signatures prove whose it is.

Limits for one network address: 120 requests a minute, 40 offers an hour, 3 openings (10 on the testnet) and 5 test payments a day. Test money goes to addresses opened here only, 100 times a day at most. A refusal says in `retryAfter` how many seconds are left. A user gets 20 offers an hour. Behind a proxy, set `BOWRN_BEHIND_PROXY=yes`, or all callers count as one. The proxy has to write the caller's address last in `X-Forwarded-For`.

## Routes

| Route                        | Answer                                                                                                                              |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET /healthz`               | the process is alive                                                                                                                |
| `GET /readyz`                | it can write, and it read the ledger in the last minute                                                                             |
| `GET /v1/status`             | network, sponsor, whether openings are `accepting`, `full` or `paused`, and how many addresses are `covered`, `active` and `closed` |
| `GET /v1/terms`              | what the owner of an address agrees to                                                                                              |
| `POST /v1/offers`            | an opening to sign                                                                                                                  |
| `POST /v1/addresses`         | takes the signatures and opens the address                                                                                          |
| `GET /v1/addresses/:address` | its state, balances and events                                                                                                      |
| `POST /v1/invoices/offers`   | an address for one payment, to sign                                                                                                 |
| `POST /v1/invoices`          | takes the signatures and opens it                                                                                                   |
| `GET /v1/invoices/:address`  | its amount, what arrived, and its state. Anyone with the address may ask                                                            |
| `GET /v1/payees/:address`    | the newest invoices of one address                                                                                                  |
| `POST /v1/test-payments`     | 5 test USDC, or what an invoice still misses                                                                                        |
| `GET /v1/bridge`             | whether a transfer from Base Sepolia can be finished now                                                                            |
| `POST /v1/arrivals`          | follows a transfer from Base Sepolia to its end; safe to repeat                                                                     |

## Invoices

An invoice is an address for one payment. [invoices.ts](src/invoices.ts) decides what happens to it: the whole amount goes to its payee, and an empty one closes after its date. It is opened, saved, sent and recovered like every other address, and it takes one of the same places.

- A part of the amount stays until the rest comes or the payee takes it. The service has no permit that moves a part.
- The payee signs for each invoice, so nobody can fill the list of someone else. One address has ten open at most.
- What an invoice is for never reaches the service. It is in the link, after the `#`.

## USDC from Base

With `BOWRN_BRIDGE_KEY_FILE`, the service finishes transfers that left Base Sepolia through Circle's CCTP. The receiving address holds no XLM, so an account of the service pays the network, about 0.004 XLM each. It never holds the USDC: Circle's message names the receiver, and Circle's contract pays that address in the same transaction.

- The hash on Stellar is saved before the transaction is sent. After a crash it is looked up first.
- Transfers under 1 USDC, and those for addresses that were not opened here, are refused.
- A fast transfer that waits for more than a day needs a new signature from Circle. The service does not ask for one yet, so mainnet refuses this setting.

## Operate it

`bowrnctl` uses the same environment as the service and works while it runs: `status`, `stop`, `start`, `invite`, `uninvite`, `reconcile`, `backup`, `send-backup`, `retry`, `clear`, and `refill` for the testnet faucet. `stop` blocks new addresses only. Deposits are still settled.

Never delete the database. It holds the only permits that bring a reserve back.

With the `BOWRN_BACKUP_` settings, an encrypted copy leaves the server before each opening and once an hour. While copies fail nothing opens, but deposits are still settled. With `BOWRN_PULSE_URL` and `BOWRN_ALARM_URL`, a monitor hears from the service every minute, and a second check hears the names of its alarms. Mainnet refuses to start without both. [deploy/README.md](../../deploy/README.md) covers the server, a lost database and a hacked website.
