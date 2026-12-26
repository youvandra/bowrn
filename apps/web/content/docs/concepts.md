# Concepts

What happens between a new key and an address that owns its reserve.

## The reserve

Stellar asks an address to lock 1.5 XLM before it can hold USDC: 1 for the address and 0.5 for its USDC line. An address without it refuses USDC. bowrn covers that reserve with Stellar's own [sponsored reserves](https://developers.stellar.org/docs/build/guides/transactions/sponsored-reserves). No XLM is sent to the address when it opens.

## Permits

The signer signs nine transactions at once: the opening, and eight permits that bowrn holds.

| Permit      | How many | Works when                   | Takes at most                                          |
| ----------- | -------- | ---------------------------- | ------------------------------------------------------ |
| Opening fee | 4        | the address holds 0.25 USDC  | 0.25 USDC, and pays 1.6 XLM in the same transaction    |
| Pause       | 2        | 30 days passed without use   | nothing. The address then accepts only up to 0.25 USDC |
| Closing     | 2        | one day passed after a pause | 0.25 USDC and the XLM inside                           |

The ledger enforces every condition in this table, so bowrn cannot use a permit early.

There are several of each because a permit works once, even when it fails. The order leaves a fee permit after each pause, so a deposit that lands just before a pause still counts.

After the first deposit every permit is dead. The opening fee moves the address past all of their numbers, in the same transaction.

## States

| State     | Meaning                                | Next                                   |
| --------- | -------------------------------------- | -------------------------------------- |
| `waiting` | open, accepts USDC, cannot pay yet     | the first 0.25 USDC makes it `active`  |
| `active`  | holds its own reserve and pays         | stays that way                         |
| `frozen`  | 30 days without a deposit              | `restore` it, or it closes a day later |
| `closed`  | gone from the ledger, reserve returned | `open` opens the same address again    |

Smaller deposits add up. An address with 0.10 USDC waits for 0.15 more.

## XLM in an unused address

A closing permit would move all XLM in the address. So the service does not close an address that holds more than 1 XLM. It leaves the address with its owner and takes back its reserve only. That is a rule of the service, and the ledger does not enforce it.
