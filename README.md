# bowrn

**bowrn is a USDC wallet on Stellar that is born open.**

A new Stellar address cannot hold USDC. The network asks for a 1.5 XLM reserve first, so a withdrawal to a fresh address is refused. bowrn covers that reserve when the address opens. The first 0.25 USDC to arrive pays the opening fee and brings 1.6 XLM, enough for the address to hold its own reserve. An address left unused for 30 days closes, and the reserve returns.

**Status:** a beta on the Stellar testnet, December 2026. It is not deployed yet and has not been audited.

| Folder         | What it is                                           |
| -------------- | ---------------------------------------------------- |
| `packages/sdk` | The TypeScript SDK. It checks everything it signs.   |
| `apps/api`     | The service that covers reserves and gets them back. |
| `apps/web`     | The website, the wallet and the documentation.       |

## Working on it

You need Node 22.18 or newer. Turn on the commit check once after cloning:

```bash
git config core.hooksPath .githooks
```

It refuses commits that contain keys, environment files or databases.

```bash
npm ci
```

```bash
npm run verify
```

[apps/api/README.md](apps/api/README.md) starts the service on the testnet. For the website, copy `apps/web/.env.example` to `apps/web/.env.local`, fill in the sponsor, and run:

```bash
npm run dev -w apps/web
```

These run against the real testnet or a real browser, and are not part of `verify`:

| Command                    | What it does                                        |
| -------------------------- | --------------------------------------------------- |
| `npm run test:screens`     | every page in Chrome, at three sizes                |
| `npm run test:testnet`     | the SDK, killed and restarted                       |
| `npm run test:testnet:api` | the service, killed and restarted                   |
| `npm run test:testnet:web` | the wallet: open, deposit, pay                      |
| `npm run test:quickstart`  | the quickstart, word for word, from an empty folder |
