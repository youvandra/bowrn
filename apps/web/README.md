# The bowrn website and wallet

The landing page at `/`, the docs and help at `/docs`, the wallet at `/app`, and the page that shows a request to its payer at `/pay`. The build writes each page of the website as HTML, and the rest runs in the browser. There is no server of its own.

## Run it on the testnet

Start [the service](../api/README.md) first, with `BOWRN_WEB_ORIGIN=http://localhost:5173`. Then copy `.env.example` to `.env.local`, fill in the sponsor's address, and:

```bash
npm run dev -w apps/web
```

- **With `VITE_PRIVY_APP_ID`** people sign in by email, and Privy keeps the key. Give the service the same app id and its verification key.
- **Without it** the wallet keeps a throwaway testnet key in the browser and asks for no account. Mainnet refuses this.

`VITE_KEY_EXPORT=yes` shows Privy's key export. Set it only after an exported key has been used in another Stellar wallet.

## How it is put together

| Folder        | What it does                                                                     |
| ------------- | -------------------------------------------------------------------------------- |
| `src/session` | who is signed in, and the only way to use their key                              |
| `src/wallet`  | the service, Stellar's records, and payments saved before they are sent          |
| `src/app`     | `pages` read data and decide; `screens` only draw what they are given            |
| `src/pay`     | what someone sees who was asked to pay. It needs no sign-in                      |
| `src/landing` | the landing page, which loads without the wallet                                 |
| `src/site`    | the docs, the legal pages and the status page                                    |
| `content`     | `bowrn.md`, the whole documentation in one file, the guides, and the legal texts |

`src/app/Frame.tsx` is the only layout: the letterbox shows the state of the address beside every page and moves when it changes, and every page starts at the same place. A page is a `Page` with a title, its content, and one main button.

`src/ui/letterbox` draws that letterbox with lines. `shapes.ts` places it in a room and `useSprings.ts` moves it, so its door can stand at any angle. It is the only illustration besides the picture at the top of the landing page.

`/docs` shows `content/bowrn.md` as it is, and its button copies it for an agent. The build fills in the addresses of the service and the list of errors, and serves the same file at `/bowrn.md`.

`plugins/pages.ts` writes every page as its own HTML file, so search engines, agents and link previews read it without running it. Titles and descriptions are in `src/site/pages.ts`. The files of the wallet and the payment page are empty and say `noindex`, and an address without a page answers 404. Each file in `content/guides` answers one question that people ask a search engine or an assistant. Its first sentence is the answer, and its last line says when the facts were checked. A new wording of the same question belongs on the same page. While the build is for the testnet, `{{today}}` warns against sending real USDC.

`plugins/documents.ts` adds `llms.txt`, `llms-full.txt`, `robots.txt`, the sitemap, and `security.txt` once `VITE_SUPPORT_EMAIL` is set. Without the service's address and the sponsor in the settings, the pages have a head and no content.

## Test it

```bash
npm run test:screens
```

Every screen at four widths, against a stand-in service: accessibility, no sideways scroll, and what happens when answers get lost.

```bash
npm run test:testnet:web
```

The real wallet, service and testnet, used by clicking. It takes about two minutes.
