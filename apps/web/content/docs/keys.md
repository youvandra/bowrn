# Keys

The key stays with you. bowrn receives signatures only.

## Programs

`fileSigner` keeps the key in a file that only your user can read.

```js
import { fileSigner } from "@bowrn/sdk/node";

const signer = await fileSigner("./agent.key");
```

It creates the file once and refuses one that other users can read. Whoever has the file controls the money. Keep it out of git and back it up: nobody can recover it for you.

## Your own signer

Anything that can sign 32 bytes with the address's Ed25519 key works, such as a wallet provider or a hardware module.

```ts
interface Signer {
  address: string;
  sign(hash: Uint8Array): Promise<Uint8Array>;
}
```

The SDK checks each signature against the address before it sends anything. A wrong key ends in `bad_signature`.

## What is checked before you sign

The SDK builds all nine transactions itself from the offer, and signs its own copies. Before that it refuses:

- terms outside your `limits`, or different from the `terms` a person accepted
- a sponsor other than the one in your code
- a starting number that does not fit the ledger, which could lock the address for good
- a closing date that does not fit the terms
- an offer for an address that is already active

Take the sponsor's address from these pages, never from an answer of the service.
