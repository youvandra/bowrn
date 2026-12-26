# How much XLM do you need to hold USDC on Stellar?

1.5 XLM, plus a little for network fees. Stellar locks 1 XLM for the address and 0.5 XLM for USDC, and you get both back when you close them.

## Where the 1.5 XLM goes

| Part                                   | XLM     |
| -------------------------------------- | ------- |
| The address itself                     | 1.0     |
| USDC turned on, called a trustline     | 0.5     |
| **Locked as reserve**                  | **1.5** |
| Each other token you turn on           | 0.5     |
| One payment, when the network is quiet | 0.00001 |

About 1.6 XLM is a comfortable start. The spare 0.1 XLM pays for thousands of payments while the network is quiet, and for fewer when it is busy.

These numbers come from Stellar’s ledger on the day at the end of this page. The network’s validators can vote to change the reserve, which is rare.

## Is 1 XLM enough?

No. It opens the address, and nothing is left for USDC. We tried it on the testnet: turning on USDC was refused with `tx_insufficient_balance`.

## Is the reserve a fee?

No. It stays yours and you cannot spend it. Send all your USDC away and turn USDC off, and 0.5 XLM is free again. Close the address into another one, and the last 1 XLM goes with it.

## Can somebody else hold it for you?

Yes. Stellar calls this a sponsored reserve: another account locks the XLM and your address holds 0. bowrn does this for each new address, until your first deposit brings 1.6 XLM and your address carries itself. It costs 0.25 USDC once.

{{today}}

## Read next

- [Can you receive USDC on Stellar without XLM?](/guides/receive-usdc-without-xlm)
- [How do you give users USDC on Stellar without XLM?](/guides/sponsor-usdc-users)

Checked on 2026-12-26.
