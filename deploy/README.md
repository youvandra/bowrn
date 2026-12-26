# Running bowrn on a server

One Linux server with systemd, Caddy and Node 22.18 or newer. Each network has its own service, settings, keys, database and releases, so the testnet can never touch real money.

| Place                          | What is there                                                 |
| ------------------------------ | ------------------------------------------------------------- |
| `/srv/bowrn/<network>/current` | the running release: `api`, `web`                             |
| `/etc/bowrn/<network>.env`     | the settings, readable by root                                |
| `/etc/bowrn/<network>/`        | the key files, readable by the `bowrn` user only              |
| `/var/lib/bowrn/<network>/`    | the database. **Never delete it, never copy an old one over** |

## Set up once

1. **Backup key.** On your own computer, with [age](https://age-encryption.org) installed, run `age-keygen -o bowrn-backup.txt`. Keep that file in your password manager. Only the line that starts with `age1` goes to the server.
2. **Storage.** A private S3 bucket with versioning on, and a lifecycle rule for the whole bucket that does three things: expire current versions after 29 days, permanently delete noncurrent versions after 1 day, and delete expired delete markers. The first alone deletes nothing in a bucket with versions, and the website promises that copies are gone after 30 days. Its access key may do `s3:PutObject` in one folder and nothing else, so a thief on the server can neither read nor delete a copy.
3. **Monitor.** Two checks on [Healthchecks.io](https://healthchecks.io), each with a period of 1 minute and a grace time of 5 minutes. `BOWRN_PULSE_URL` calls you on silence, and `BOWRN_ALARM_URL` on every new alarm. They are two because a check that is already down does not call again. Add a second monitor elsewhere for the website itself.
4. **Server.** As root:

   ```bash
   useradd --system --home-dir /var/lib/bowrn --shell /usr/sbin/nologin bowrn
   install -d -m 755 /srv/bowrn /srv/bowrn/testnet /etc/bowrn /var/lib/bowrn
   install -d -m 700 -o bowrn -g bowrn /etc/bowrn/testnet /var/lib/bowrn/testnet
   install -m 644 bowrn@.service /etc/systemd/system/
   install -m 755 bowrnctl /usr/local/sbin/
   ```

5. **Settings.** Fill in [`apps/api/.env.example`](../apps/api/.env.example) as `/etc/bowrn/testnet.env`, mode 600. Set `BOWRN_DATABASE=/var/lib/bowrn/testnet/bowrn.db`, `BOWRN_BEHIND_PROXY=yes`, and a `BOWRN_PORT` for each network. Key files belong to `bowrn` with mode 400.
6. **Website.** Import `server/Caddyfile` in the server's own Caddyfile. Run `caddy validate` before `systemctl reload caddy`, because other websites may share it.

## Release

On your computer, from a clean commit. Git ignores files that end in `.env`. The settings file holds the `VITE_` values of [`apps/web/.env.example`](../apps/web/.env.example), with `https://bowrn.youvan.dev/api` as the service.

```bash
npm run release -- web.testnet.env
```

Copy the file it names to the server, with `server/install.sh`. As root:

```bash
sh install.sh testnet bowrn-testnet-0123456789.tgz
```

It goes back to the release before when the new one is not ready within a minute. Once the cause is gone, run the same command again. The first time it only puts the release in place, and tells you to create the database and start the service.

## When something is wrong

Look first. None of these change anything:

```bash
bowrnctl testnet status
bowrnctl testnet reconcile
journalctl -u bowrn@testnet -n 100
```

**Stop new addresses.** `bowrnctl testnet stop`. Deposits, payments and closings go on. `start` undoes it.

**Page down: the website may be hacked.**

1. `touch /srv/bowrn/DOWN`. Every page is a notice from the next request on.
2. In Privy's dashboard, remove the website from the allowed domains. A page that is already open can sign until this is done.
3. `bowrnctl testnet stop`.
4. Find out what happened, release a clean build, put the domain back, and only then `rm /srv/bowrn/DOWN`.

**The server or its database is lost.**

1. Make sure that the old server is off. Two services with one database use up each other's permits.
2. Download the newest copy from the bucket and open it on your computer: `age -d -i bowrn-backup.txt -o bowrn.db <copy>`.
3. Set up the server as above, but put `bowrn.db` in place of `init`, owned by `bowrn` with mode 600.
4. `bowrnctl testnet reconcile`. An address that is "only on the ledger" means that a newer copy exists.
5. Start the service. It settles whatever happened in between from the ledger.

**The sponsor's key is stolen.** `stop`, then move the spare XLM and USDC to a new account at once. Permits name the old account, so leave 1.6 XLM there for each open address and let it run until every address has settled or closed. Money of owners is not at risk: the key signs for the sponsor alone.

**Horizon is down.** Nothing opens and nothing is lost. After half an hour set `BOWRN_HORIZON` to [another provider](https://developers.stellar.org/docs/data/apis/horizon/providers) and restart.

**Alarms.** `status` lists them. `loan:` and `treasury` go away by themselves once solved, and `faucet` with the next test payment. When the faucet is low, `bowrnctl testnet refill 1000` buys test USDC with its test XLM. `failed:` stays until `bowrnctl testnet clear <alarm>`.

## Rehearsals

`npm run test:testnet:api` loses the database on purpose and goes on from the last encrypted copy, on the real testnet. `BOWRN_RELEASE=<unpacked release>` does the same with a built release. Rehearse a page down on the server after the first install, and once a month a restore from the real bucket.
