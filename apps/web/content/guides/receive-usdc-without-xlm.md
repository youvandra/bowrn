# Can you receive USDC on Stellar without XLM?

Yes, if somebody covers the reserve for you. On its own, a new Stellar address refuses USDC until it holds 1.5 XLM.

## Three ways to do it

| Way                                  | What it takes                                                       | Choose it when                                  |
| ------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------- |
| Send XLM first                       | About 1.6 XLM at your address, then USDC turned on in your wallet   | You can buy or withdraw a little XLM            |
| Use a wallet that covers the reserve | An address at a wallet that does this. bowrn is one{{where}}        | USDC is all you have, or all you can be paid in |
| Take another network                 | A wallet there, and a little of that network’s own coin for sending | Nothing you do needs Stellar                    |

If a little XLM is easy for you to get, the first way is the cheapest. On 26 December 2026, 1.5 XLM cost about 0.18 USDC on Stellar’s own market.

## You have 5 USDC and no XLM

{{today}}

This is how a first deposit goes with bowrn:

1. You open an address. It holds 0 XLM and accepts USDC, because bowrn covers the reserve of 1.5 XLM.
2. You withdraw 5.00 USDC to it and choose the Stellar network.
3. The first 0.25 USDC pays the opening fee. You keep 4.75 USDC and get 1.6 XLM.
4. From then on the address carries its own reserve: 1.5 XLM stays locked, and the rest pays network fees. Later deposits cost nothing at bowrn.

Look at your exchange’s own withdrawal fee and minimum first. On 5 USDC, a fee of 1 USDC takes a fifth.

## When this happens

- Your exchange or app pays out USDC, and the smallest XLM withdrawal is more than you want to spend.
- A client, an employer or a program pays you in USDC, and you have never held a coin.
- You send USDC to somebody who has just installed a wallet.
- A program needs an address of its own and cannot go shopping for XLM.

## What does not get around it

- **Sending 1 XLM.** The address then exists, and Stellar still refuses to turn on USDC there. That takes 0.5 XLM more.
- **Having the sender pay the network fee.** The fee and the reserve are two separate things.
- **A claimable balance.** The sender can park USDC for you this way, and you still have to turn on USDC before you can claim it.

We tried the first and the last on Stellar’s testnet. The network answered `tx_insufficient_balance` and `op_no_trust`.

## Read next

- [How much XLM do you need to hold USDC?](/guides/xlm-needed-for-usdc)
- [Why did my USDC withdrawal to Stellar fail?](/guides/usdc-withdrawal-to-stellar-failed)

Checked on 2026-12-26.
