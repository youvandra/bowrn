# bowrn

bowrn is a dollar wallet on Stellar. A new address can receive USDC right away, before its owner has any XLM. bowrn lends the opening cost and takes it back from the first USDC that arrives. If the owner never comes, the unused address is closed and the loan returns.

**Status:** being built, December 2026. There is nothing to run yet.

## Working on it

You need Node 22.18 or newer. Turn on the commit check once after cloning:

```bash
git config core.hooksPath .githooks
```

It refuses commits that contain keys, environment files or databases.
