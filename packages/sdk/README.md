# The bowrn SDK

It opens a Stellar USDC address before its owner holds any XLM, and pays from it. Testnet only for now.

```js
import { Bowrn } from "@bowrn/sdk";
import { fileSigner } from "@bowrn/sdk/node";

const bowrn = new Bowrn({ url, sponsor });
const account = await bowrn.open({ signer: await fileSigner("./agent.key"), limits });
await account.waitUntilActive();
await account.pay({ to, amount: "1.00" });
```

The [documentation](https://bowrn.youvan.dev/docs) has a quickstart that runs as it stands, every function and every error. The SDK is not on npm yet, so the website serves the package.

## Where to look

| File                         | What it does                                                           |
| ---------------------------- | ---------------------------------------------------------------------- |
| [opening.ts](src/opening.ts) | builds the transaction that opens an address, and reads one            |
| [permits.ts](src/permits.ts) | builds the ten permits                                                 |
| [offer.ts](src/offer.ts)     | compares what the service proposes with what was built and agreed here |
| [invoice.ts](src/invoice.ts) | builds an address for one payment, its permits and its key             |
| [payment.ts](src/payment.ts) | builds a payment, and refuses one that could not arrive                |
| [settle.ts](src/settle.ts)   | sends a payment until the ledger says what became of it                |

`@bowrn/sdk/protocol` is for the bowrn service and wallet. A program needs only the two imports above.
