# Testnet

Everything here runs on Stellar's test network, with USDC that is worth nothing.

|             |                                                                            |
| ----------- | -------------------------------------------------------------------------- |
| Service     | `{{api}}`                                                                  |
| Sponsor     | `{{sponsor}}`                                                              |
| USDC issuer | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`                 |
| Explorer    | [stellar.expert/explorer/testnet](https://stellar.expert/explorer/testnet) |

## Test USDC

```js
const deposit = await bowrn.sendTestUsdc(account.address);
```

It sends 5 USDC from an ordinary address, the way an exchange sends a withdrawal. You get back the sender and the hash. Circle's own [faucet](https://faucet.circle.com) works too.

## Resets

Stellar erases the testnet from time to time, and every address with it. Open yours again afterwards.

## Mainnet

The SDK is not open to others on mainnet. The network is part of the code, so a program written today changes two lines later.
