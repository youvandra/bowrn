# How do you give users USDC on Stellar without XLM?

Sponsor their reserve. One transaction creates the address with 0 XLM and turns on USDC, while 1.5 XLM is locked in your account for each user.

## The transaction

Both sides sign it: you pay, and the user agrees to the trustline.

```js
const transaction = new TransactionBuilder(sponsorAccount, { fee: "1000", networkPassphrase })
  .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: user }))
  .addOperation(Operation.createAccount({ destination: user, startingBalance: "0" }))
  .addOperation(Operation.changeTrust({ asset: usdc, source: user }))
  .addOperation(Operation.endSponsoringFutureReserves({ source: user }))
  .setTimeout(60)
  .build();
```

We ran it on the testnet with `@stellar/stellar-sdk`. The new address held 0 XLM, accepted USDC, and counted 3 base reserves of 0.5 XLM against the sponsor.

## The part that costs you

Opening is easy. Getting your XLM back is hard:

- **1,000 users lock 1,500 XLM**, also those who never come back.
- **You cannot simply stop sponsoring.** While the user has no XLM, Stellar refuses with `op_low_reserve`. We tried that as well.
- **You cannot close the address alone.** That takes the user’s signature.
- **The user still cannot send.** A payment has a network fee in XLM, so you either pay it with a fee bump or give them some.

## Three ways to get it back

| Way                                     | What happens to the 1.5 XLM                       |
| --------------------------------------- | ------------------------------------------------- |
| Treat it as a cost of each user         | It stays locked until the user closes the address |
| Give the user XLM, then stop sponsoring | Yours is free again, and you paid for theirs      |
| Take it from the first deposit          | The user’s own first USDC buys the reserve        |

bowrn does the third. When the address opens, the user signs in advance what may happen later. The first 0.25 USDC to arrive pays the opening fee and brings 1.6 XLM, and the sponsor’s reserve comes free in the same transaction. If nothing arrives for 30 days, the address is paused, and it closes a day later.

## Where this fits

- A wallet or an app that covers reserves today, and wants them back from users who never return.
- Payouts to people who have never held a coin.
- An app where each user gets a USDC address at sign-up.
- An agent that earns or spends USDC and needs an address of its own.

The [bowrn SDK](/docs) opens such an address from TypeScript. Its documentation is one prompt for your coding agent.

{{today}}

## Read next

- [How much XLM do you need to hold USDC?](/guides/xlm-needed-for-usdc)
- [Docs](/docs)

Checked on 2026-12-26.
