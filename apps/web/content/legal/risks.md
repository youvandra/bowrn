# Risks

What can go wrong, in plain words. Read this before real money is involved.

## Payments are final

A payment to a wrong address is gone. So is one to an exchange without the memo it asked for. Compare the whole address, since thieves make addresses that begin and end like one you know.

{{#email}}

## Your sign-in is your wallet

Whoever controls your email can reach your address. If you lose the email and never exported the key, you can lose access.
{{/email}}
{{#browser}}

## This browser is your wallet

Your key is kept in this browser and nowhere else. If you clear its data, use a private window or lose the device, the address and what is in it are gone, unless you exported the key. Whoever can use this browser can pay from your address. Nobody can restore a lost key, bowrn included.
{{/browser}}

## USDC is issued by a company

Circle issues USDC and can freeze it at an address. Its value depends on Circle.

## An unused address closes

After 30 days without a deposit it is paused, and it closes a day later. A payment sent to a closed address is refused by the network and stays with its sender. Exchanges can hold a withdrawal for days, so do not wait until the last one.

## bowrn is new

It is a beta by a small project, and nobody outside has audited it. If the service stops before your first deposit is settled, the deposit stays in your address and cannot be sent until the service is back. An active address does not need the service to exist, though this website is needed to use it here. With an exported key it opens in any Stellar wallet.

## Networks fail

{{#email}}Privy, {{/email}}Stellar and Horizon can be slow or down. The wallet then shows the last balance it read, and when it read it.

{{contact}}
