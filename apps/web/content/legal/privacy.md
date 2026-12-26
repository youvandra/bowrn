# Privacy

What bowrn keeps, why, and for how long. This is a draft for the testnet beta.

## What the service keeps

| What                                  | Why                                              | How long                          |
| ------------------------------------- | ------------------------------------------------ | --------------------------------- |
| Your address and its signed permits   | to settle the first deposit or close the address | as long as the service runs       |
| The user number from your sign-in     | so that each person opens one address            | as long as the service runs       |
| A one-way hash of an invited email    | to know who may open an address                  | until the invitation is withdrawn |
| A salted hash of your network address | to limit how many addresses one place opens      | one day                           |
| Encrypted copies of the first three   | to settle your address after a server is lost    | 30 days                           |

The service never stores your email itself, and never receives your key.

## What your browser keeps

A payment you signed, until it has an answer. In the testnet wallet without email, also your key. There is no analytics, and no advertising.

## Others who see something

- **Privy** handles sign-in by email and keeps your key. It has its own [privacy policy](https://www.privy.io/privacy-policy).
- **Stellar** is public. Anyone can see every address, amount and memo, for good. Do not write personal details in a memo.
- **Horizon and Fontshare** serve the ledger and the typeface, so they see the network address of your browser.

## Your choices

You can use an address without telling anyone it is yours. What is on Stellar cannot be deleted by anyone.

{{contact}}
