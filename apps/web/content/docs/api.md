# API

The HTTP service behind the SDK. Most programs never call it directly.

The testnet service is at `{{api}}`. Bodies and answers are JSON.

| Route                         | Answer                                                                     |
| ----------------------------- | -------------------------------------------------------------------------- |
| `GET /v1/status`              | network, sponsor, and whether openings are `accepting`, `full` or `paused` |
| `GET /v1/terms`               | the current terms                                                          |
| `POST /v1/offers`             | an opening to sign                                                         |
| `POST /v1/addresses`          | takes the signatures and opens the address                                 |
| `GET /v1/addresses/{address}` | state, balances and events                                                 |
| `POST /v1/test-payments`      | sends 5 test USDC                                                          |

```bash
curl {{api}}/v1/terms
```

Use the SDK for offers. It rebuilds and checks what the service proposes, and signing an unchecked offer can lock an address.

## Answers

Amounts are text with up to seven decimals, such as `"4.7500000"`. A balance can be up to ten seconds old. A failure has a `code` from [Errors](/docs/errors), a `message` and a `requestId`.

An address lists its events, oldest first, each with the `hash` of its transaction:

`address.opened`, `address.activated`, `address.frozen`, `address.restored`, `address.closed`.

There are no webhooks. Ask for the address again, every two seconds at most.

## Limits

For each network address: 120 requests a minute, 40 offers an hour, 3 new addresses and 10 test payments a day. Beyond that the answer is `rate_limited`.
