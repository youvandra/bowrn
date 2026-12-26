# Why did my USDC withdrawal to Stellar fail?

Most likely the address cannot hold USDC yet: it has no XLM, or USDC was never turned on there. Stellar refuses such a payment whole, so the USDC stays with the sender.

## What the error means

| Error                     | What is wrong                                 | What fixes it                                          |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------ |
| `op_no_destination`       | The address does not exist on Stellar yet     | At least 1.5 XLM at the address, then USDC turned on   |
| `op_no_trust`             | The address exists, and USDC is not turned on | USDC turned on in the wallet, which locks 0.5 XLM more |
| `tx_insufficient_balance` | You tried to turn on USDC with too little XLM | A little more XLM, about 1.6 in total                  |

Exchanges often show their own words, such as "address not activated" or "no trustline". They mean the first two.

## Where your USDC is now

Still with the sender. We sent 5 test USDC to an address that did not exist, and then to one without USDC turned on. Both payments were refused, and the sender still had every USDC. Only the network fee was gone, a fraction of a cent.

An exchange can take a while to put the amount back into your balance. If it does not show up, give its support the transaction id.

## Fix it with XLM

1. Withdraw about 1.6 XLM to the same address. That opens it.
2. In your wallet, turn on USDC. Some wallets call it adding an asset or a trustline. Choose the one issued by `circle.com`.
3. Withdraw the USDC again. Try a small amount first.

## Fix it without XLM

Use an address whose reserve somebody else covers. A bowrn address accepts USDC with 0 XLM on it, and the first 0.25 USDC to arrive pays the opening fee.

{{today}}

## It says completed, and nothing arrived

- **Look up your address** on [stellar.expert](https://stellar.expert). If the payment is listed there, it arrived, and your wallet may only be hiding USDC.
- **Check the network.** A withdrawal on another network never reaches a Stellar address. A Stellar address has 56 characters and starts with G.
- **You sent it to an exchange.** Then the memo decides who gets it. Read [when a memo is needed](/guides/usdc-stellar-memo).

## Read next

- [Can you receive USDC on Stellar without XLM?](/guides/receive-usdc-without-xlm)
- [How much XLM do you need to hold USDC?](/guides/xlm-needed-for-usdc)

Checked on 2026-12-26.
