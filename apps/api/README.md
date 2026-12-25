# The bowrn service

It covers the reserve of new addresses and gets it back: from the first deposit, or by closing an address nobody used.

- **The ledger decides.** Every transaction is saved before it is sent, and settled by what the ledger shows. A crash or a lost answer changes nothing.
- **One request every five seconds** reads every covered address, whatever their number.
- **It runs on the testnet only.** Requests are not authorized yet, so it refuses to start on mainnet.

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

## Routes

| Route                        | Answer                                                                     |
| ---------------------------- | -------------------------------------------------------------------------- |
| `GET /healthz`               | the process is alive                                                       |
| `GET /readyz`                | it can write, and it read the ledger in the last minute                    |
| `GET /v1/status`             | network, sponsor, and whether openings are `accepting`, `full` or `paused` |
| `GET /v1/terms`              | what the owner of an address agrees to                                     |
| `POST /v1/offers`            | an opening to sign                                                         |
| `POST /v1/addresses`         | takes the signatures and opens the address                                 |
| `GET /v1/addresses/:address` | its state, balances and events                                             |
| `POST /v1/test-payments`     | 5 test USDC                                                                |

## Operate it

`bowrnctl` uses the same environment as the service and works while it runs: `status`, `stop`, `start`, `reconcile`, `backup`, `retry`, `clear`. `stop` blocks new addresses only. Deposits are still settled.

Never delete the database. It holds the only permits that bring a reserve back. If it is lost, restore the backup.
