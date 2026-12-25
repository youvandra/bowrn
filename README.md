# bowrn

**bowrn is a USDC wallet on Stellar that is born open.**

A new Stellar address cannot hold USDC. The network asks for a 1.5 XLM reserve first, so a withdrawal to a fresh address is refused. bowrn covers that reserve when the address opens. The first 0.25 USDC to arrive pays the opening fee and brings 1.6 XLM, enough for the address to hold its own reserve. An address left unused for 30 days closes, and the reserve returns.

**Status:** being built, December 2026. There is nothing to run yet.

## Working on it

You need Node 22.18 or newer. Turn on the commit check once after cloning:

```bash
git config core.hooksPath .githooks
```

It refuses commits that contain keys, environment files or databases.
