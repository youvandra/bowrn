# Security

What you trust when you use bowrn, and what you do not have to.

## Enforced by the ledger

- bowrn has no key of yours. Its permits are finished transactions, and changing one breaks its signature.
- Before the first deposit, a permit can take 0.25 USDC and never more. Closing also takes the XLM inside, and works only after 30 unused days and a pause.
- After the first deposit no permit works.

## Trusted to the service

- To use the opening fee permit when a deposit arrives. If the service is down, the deposit waits in your address and you cannot pay until it is back.
- To leave an unused address with more than 1 XLM open. See [Concepts](/docs/concepts#xlm-in-an-unused-address).

## Trusted to others

- Horizon, Stellar's API, for reading the ledger. The SDK accepts another provider through `ledger`.
- Circle, which issues USDC and can freeze it.
- Privy, which keeps the keys of people who use the wallet with an email. The SDK does not use Privy.

## How it is tested

The suite runs against a stand-in for Stellar that loses answers and falls behind. It kills the service at three moments of each kind of transaction it sends, 24 cases in all, and expects the same end every time. On the real testnet, a program that uses the SDK is killed after opening and again while paying, and ends with one address and one payment.

## Limits

- Nobody outside the project has audited the code.
- This is a beta without a promise about uptime.
- The 30 day wait has been tested with shorter times only.

{{contact}}
