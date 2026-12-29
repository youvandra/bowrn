# Privacy

What bowrn keeps, why, and for how long. This is a draft for the testnet beta.

## What the service keeps

| What                                  | Why                                              | How long                    |
| ------------------------------------- | ------------------------------------------------ | --------------------------- |
| Your address and its signed permits   | to settle the first deposit or close the address | as long as the service runs |
| A request: its amount and its date    | to pass the payment on to you                    | as long as the service runs |
| A transfer you bring from Base        | to finish it on Stellar                          | as long as the service runs |
| A salted hash of your network address | to limit how many addresses one place opens      | one day                     |

{{#email}}
Signing in with an email adds:

- **The user number from your sign-in**, so that each person opens one address. Kept as long as the service runs.
- **A one-way hash of an invited email**, to know who may open an address. Kept until the invitation is withdrawn.
- **Encrypted copies of all of this**, to settle your address after a server is lost. Kept for 30 days.

The service never stores your email itself, and never receives your key.
{{/email}}
{{#browser}}
The service asks for no name and no email, and never receives your key.
{{/browser}}

## What your browser keeps

{{#browser}}Your key, until you sign out or clear the browser. {{/browser}}A payment you are writing, until you send it or close the tab. A payment you signed, until it has an answer. A transfer from Base, until it has arrived. What your requests are for, until you sign out. That text is also in the link you share, so whoever has the link can read it, and the service never receives it. There is no analytics, and no advertising.

## Others who see something

{{#email}}

- **Privy** handles sign-in by email and keeps your key. It has its own [privacy policy](https://www.privy.io/privacy-policy).
  {{/email}}
- **Stellar** is public. Anyone can see every address, amount and memo, for good. Do not write personal details in a memo.
- **Horizon and Fontshare** serve the ledger and the typeface, so they see the network address of your browser.

## Your choices

You can use an address without telling anyone it is yours. What is on Stellar cannot be deleted by anyone.

{{contact}}
