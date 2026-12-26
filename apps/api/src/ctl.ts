#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fromUnits, TESTNET } from "@bowrn/sdk/protocol";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { Backup } from "./backup.ts";
import { horizonChain } from "./chain.ts";
import { type Config, readConfig } from "./config.ts";
import { log, reasonOf } from "./log.ts";
import { identityOf } from "./service.ts";
import { Store } from "./store.ts";

const HELP = `bowrnctl <command>, with the same environment as the service

  init                 create the database, once
  status               openings, addresses, sends on their way and alarms
  stop                 open no new addresses; everything else keeps working
  start                open new addresses again
  invite <email>       let this person open an address; only a hash is saved
  uninvite <email>     take the invitation back; an open address keeps working
  reconcile            compare the database with the ledger; changes nothing
  backup <file>        write a complete copy while the service runs
  send-backup          send an encrypted copy to the backup storage now
  retry <loan>         allow the last permits of a loan to be used
  clear <alarm>        remove an alarm that has been dealt with
  refill <usdc>        buy test USDC for the faucet with its own test XLM
  testnet-keys <dir>   create and fund the accounts of a service on the testnet`;

type Command = (config: Config, argument: string) => Promise<void> | void;
const print = (text: string) => process.stdout.write(`${text}\n`);

const COMMANDS: Record<string, Command> = {
  init: (config) => {
    Store.create(config.database, identityOf(config)).close();
    print(`Created ${config.database}.`);
  },
  status: (config) =>
    withStore(config, (store) => {
      const { open, recent } = store.places(Date.now() / 1000 - 86_400);
      print(`openings   ${store.meta("stopped") === "yes" ? "stopped by an operator" : "allowed"}`);
      print(`covered    ${open} of ${config.maxOpen}, ${recent} of ${config.maxPerDay} in the last day`);
      print(
        `open to    ${config.signIn ? describeOpenTo(config.signIn.openTo, store) : "anyone, no sign-in"}`,
      );
      print(`database   ${store.isIntact() ? "intact" : "DAMAGED"}`);
      print(`last copy  ${store.meta("copiedAt") ?? (config.backup ? "none yet" : "not set up")}`);
      for (const { id, address, state, burned } of store.covered())
        print(`loan ${id}  ${state}  ${address}  burned ${burned}`);
      for (const { loanId, kind, hash } of store.pendingSends())
        print(`sending    ${kind} for loan ${loanId}  ${hash}`);
      for (const { key, message, since } of store.alarms()) {
        print(`ALARM      ${key}  ${new Date(since * 1000).toISOString()}  ${message}`);
      }
    }),
  stop: (config) => withStore(config, (store) => store.setMeta("stopped", "yes")),
  invite: (config, email) =>
    withStore(config, (store) => store.invite(requiredEmail(email), Math.floor(Date.now() / 1000))),
  uninvite: (config, email) =>
    withStore(config, (store) => {
      if (!store.uninvite(requiredEmail(email))) throw new Error("There is no such invitation.");
    }),
  start: (config) => withStore(config, (store) => store.setMeta("stopped", "no")),
  reconcile: (config) => withStore(config, (store) => reconcile(config, store)),
  backup: (config, file) => withStore(config, (store) => store.copyTo(required(file, "a file"))),
  "send-backup": (config) =>
    withStore(config, async (store) => {
      if (!config.backup) throw new Error("BOWRN_BACKUP_URL is not set.");
      const sent = await new Backup(config.backup, config.database, store, log).send();
      if (!sent) throw new Error("The copy did not arrive.");
    }),
  retry: (config, id) =>
    withStore(config, (store) => {
      const loan = store.loan(Number(required(id, "a loan number")));
      store.change(loan.id, { allowed: true, retryAt: 0, attempts: 0 });
    }),
  refill: (config, usdc) => refill(config, required(usdc, "an amount of USDC")),
  clear: (config, key) => withStore(config, (store) => store.clear(required(key, "an alarm"))),
};

async function withStore(config: Config, job: (store: Store) => Promise<void> | void) {
  const store = Store.open(config.database, identityOf(config));
  try {
    await job(store);
  } finally {
    store.close();
  }
}

async function reconcile(config: Config, store: Store) {
  const { ledger, accounts } = await horizonChain(config.network).sponsored(config.sponsor.publicKey());
  const saved = new Set(store.covered().map(({ address }) => address));
  const unknown = [...accounts.keys()].filter((address) => !saved.has(address));
  const gone = [...saved].filter((address) => !accounts.has(address));
  print(`ledger ${ledger}: ${accounts.size} covered there, ${saved.size} in the database`);
  for (const address of unknown) print(`only on the ledger     ${address}`);
  for (const address of gone) print(`only in the database   ${address}`);
}

const describeOpenTo = (openTo: string, store: Store) =>
  openTo === "everyone" ? "everyone who signs in" : `${store.invited()} invited people`;

function requiredEmail(value: string): string {
  if (!/^[^\s@]+@[^\s@]+$/.test(value)) throw new Error("Name an email address.");
  return value;
}

function required(value: string, what: string): string {
  if (!value) throw new Error(`Name ${what}.`);
  return value;
}

/** Most XLM one purchase of test USDC may take. Friendbot gives 10,000. */
const MAX_XLM = "5000";

/** Buys on the testnet market. The first purchase also makes the account accept USDC. */
async function buyTestUsdc(horizon: Horizon.Server, key: Keypair, usdc: string) {
  const address = key.publicKey();
  const transaction = new TransactionBuilder(await horizon.loadAccount(address), {
    fee: "2000",
    networkPassphrase: TESTNET.passphrase,
  })
    .addOperation(Operation.changeTrust({ asset: TESTNET.usdc }))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: MAX_XLM,
        destination: address,
        destAsset: TESTNET.usdc,
        destAmount: usdc,
      }),
    )
    .setTimeout(60)
    .build();
  transaction.sign(key);
  await horizon.submitTransaction(transaction);
}

async function refill({ faucet, network, networkName }: Config, usdc: string) {
  if (networkName !== "testnet" || !faucet) throw new Error("There is no faucet here.");
  await buyTestUsdc(new Horizon.Server(network.horizon), faucet, usdc);
  const account = await horizonChain(network).account(faucet.publicKey());
  print(`The faucet has ${fromUnits(account?.usdc?.balance ?? 0n)} test USDC.`);
}

/** Throwaway keys with friendbot's XLM and USDC bought on the testnet market. */
async function createTestnetKeys(folder: string) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const horizon = new Horizon.Server(TESTNET.horizon);
  for (const [name, usdc] of [
    ["sponsor", "5"],
    ["faucet", "250"],
    ["bridge", undefined],
  ] as const) {
    const key = Keypair.random();
    // Saved before it is funded, and never written over an existing key.
    writeFileSync(join(folder, `${name}.key`), `${key.secret()}\n`, { mode: 0o600, flag: "wx" });
    const address = key.publicKey();
    await horizon.friendbot(address).call();
    if (usdc) await buyTestUsdc(horizon, key, usdc);
    print(`${name} ${address}`);
  }
}

const [name = "", argument = ""] = process.argv.slice(2);
try {
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (name === "testnet-keys") await createTestnetKeys(required(argument, "a folder"));
  else if (command) await command(readConfig(process.env), argument);
  else print(HELP);
} catch (error) {
  process.stderr.write(`${reasonOf(error)}\n`);
  process.exit(1);
}
