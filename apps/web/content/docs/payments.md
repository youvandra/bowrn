# Payments and Retries

A payment can lose its answer on the way. Here is how to never pay twice.

## The short way

```js
const payment = await account.pay({
  to: "G...",
  amount: "8.00",
  memo: { type: "text", value: "order 42" },
});
```

`pay` checks the receiver, signs, sends, and waits for a final answer. It talks to Stellar directly, so it works while the bowrn service is down. Payments made at the same time go one after another.

| Status      | Meaning             | What to do                                     |
| ----------- | ------------------- | ---------------------------------------------- |
| `confirmed` | the money arrived   | nothing                                        |
| `failed`    | it can never arrive | pay again if you still want to                 |
| `pending`   | nobody knows yet    | resume this one. A new payment could pay twice |

## The way that survives a crash

Save the signed payment before you send it.

```js
import { readFile, writeFile } from "node:fs/promises";

const saved = await readFile("payment.xdr", "utf8").catch(() => undefined);

if (saved) {
  const payment = await account.resumePayment(saved);
  console.log(payment.status, payment.hash);
} else {
  const payment = await account.preparePayment({ to: "G...", amount: "8.00" });
  await writeFile("payment.xdr", payment.xdr);
  console.log(await payment.submit());
}
```

`resumePayment` sends the same bytes again. Stellar accepts a transaction once, so repeating it is safe. A payment expires after 60 seconds, and only then can it become `failed`.

Delete the file once the status is `confirmed` or `failed`. Send one prepared payment before you prepare the next, because two prepared together share a number.

## Memos

An exchange often needs a memo to credit you. The types are `text`, `id` and `hash`. If the receiver requires one, `pay` refuses with `memo_required` before it signs.
