# Errors

Every failure has a code, and says whether the same call can succeed later.

```js
import { BowrnError } from "@bowrn/sdk";

try {
  await bowrn.open({ signer, limits });
} catch (error) {
  if (error instanceof BowrnError && error.retryable) {
    // The same call may succeed later, without a change.
  } else {
    throw error;
  }
}
```

The SDK already repeats calls that got no answer. Branch on `code`, never on the message: messages can change.

{{errors}}
