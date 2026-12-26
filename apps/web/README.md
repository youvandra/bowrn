# The bowrn website and wallet

The landing page at `/`, help at `/help`, and the wallet at `/app`. Everything here runs in the browser. There is no server of its own.

## Run it on the testnet

Start [the service](../api/README.md) first, with `BOWRN_WEB_ORIGIN=http://localhost:5173`. Then copy `.env.example` to `.env.local`, fill in the sponsor's address, and:

```bash
npm run dev -w apps/web
```

- **With `VITE_PRIVY_APP_ID`** people sign in by email, and Privy keeps the key. Give the service the same app id and its verification key.
- **Without it** the wallet keeps a throwaway testnet key in the browser and asks for no account. Mainnet refuses this.

`VITE_KEY_EXPORT=yes` shows Privy's key export. Set it only after an exported key has been used in another Stellar wallet.

## How it is put together

| Folder        | What it does                                                            |
| ------------- | ----------------------------------------------------------------------- |
| `src/session` | who is signed in, and the only way to use their key                     |
| `src/wallet`  | the service, Stellar's records, and payments saved before they are sent |
| `src/app`     | `pages` read data and decide; `screens` only draw what they are given   |
| `src/landing` | the website, which loads without the wallet                             |

`src/app/Frame.tsx` is the only layout: the letterbox shows the state of the address beside every page, and every page starts at the same place. A page is a `Page` with a title, its content, and one main button.

## Test it

```bash
npm run test:screens
```

Every screen at three widths, against a stand-in service: accessibility, no sideways scroll, and what happens when answers get lost.

```bash
npm run test:testnet:web
```

The real wallet, service and testnet, used by clicking. It takes about a minute.
