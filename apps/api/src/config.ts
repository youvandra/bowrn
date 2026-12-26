import { createPublicKey, type KeyObject } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { MAINNET, type Network, parseAmount, TESTNET, type Terms } from "@bowrn/sdk/protocol";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { Encrypter } from "age-encryption";
import { z } from "zod";

const DAY = 86_400;
const amount = z.string().refine((text) => parseAmount(text) !== undefined, "not a Stellar amount");
const count = z.coerce.number().int().positive();

const shape = z.object({
  BOWRN_NETWORK: z.enum(["testnet", "mainnet"]),
  /** Address of the sponsor. The key has to match it, so a wrong key file stops the start. */
  BOWRN_SPONSOR: z.string().refine((text) => StrKey.isValidEd25519PublicKey(text), "not a Stellar address"),
  BOWRN_SPONSOR_KEY_FILE: z.string().min(1),
  /** Sends test USDC on request. Testnet only. */
  BOWRN_FAUCET_KEY_FILE: z.string().min(1).optional(),
  /** Pays the network to finish transfers from another chain. Testnet only. */
  BOWRN_BRIDGE_KEY_FILE: z.string().min(1).optional(),
  BOWRN_DATABASE: z.string().min(1),
  /** The one web origin allowed to call this service from a browser, or "*" for all of them on a testnet. */
  BOWRN_WEB_ORIGIN: z.union([z.literal("*"), z.url()]).optional(),
  /** Privy's app id and public verification key, from its dashboard. With them, every address belongs to a sign-in. */
  BOWRN_PRIVY_APP_ID: z.string().min(1).optional(),
  BOWRN_PRIVY_PUBLIC_KEY: z.string().min(1).optional(),
  /** Who may open an address after signing in. `bowrnctl invite` adds people. */
  BOWRN_OPEN_TO: z.enum(["invited", "everyone"]).default("invited"),
  /** "yes" only behind a proxy of ours, which writes the caller's address into X-Forwarded-For. */
  BOWRN_BEHIND_PROXY: z.enum(["yes", "no"]).default("no"),
  /** Limits for one network address, except that offers are counted for each user as well. */
  BOWRN_REQUESTS_PER_MINUTE: count.default(120),
  BOWRN_OFFERS_PER_HOUR: count.default(20),
  /** Left empty: 3 on mainnet, where each one locks real XLM, and 10 on the testnet. */
  BOWRN_OPENINGS_PER_DAY: count.optional(),
  BOWRN_TEST_PAYMENTS_PER_DAY: count.default(5),
  /** Test payments for everybody together, so nobody can empty the faucet in a day. */
  BOWRN_TEST_PAYMENTS_TOTAL: count.default(100),
  /** Folder in an S3 bucket for encrypted copies of the database. With it, nothing opens before it is copied. */
  BOWRN_BACKUP_URL: z.url().optional(),
  /** Holds "access key id:secret access key", allowed to add files to that folder and nothing else. */
  BOWRN_BACKUP_KEY_FILE: z.string().min(1).optional(),
  /** The public age key the copies are encrypted for. Its secret half never comes near this server. */
  BOWRN_BACKUP_RECIPIENT: z.string().min(1).optional(),
  /** A Healthchecks.io address. It hears from this service every minute, and calls the operator when it does not. */
  BOWRN_PULSE_URL: z.url().optional(),
  /** A second one for alarms. One that already reports trouble would not call again when the service goes silent. */
  BOWRN_ALARM_URL: z.url().optional(),
  BOWRN_HORIZON: z.url().optional(),
  /** Where the price of XLM is read. Always mainnet, because test XLM has no price. */
  BOWRN_PRICE_HORIZON: z.url().default(MAINNET.horizon),
  BOWRN_HOST: z.string().default("127.0.0.1"),
  BOWRN_PORT: z.coerce.number().int().min(0).max(65_535).default(4100),
  /**
   * Places for everybody together. Left empty: 50 and 20 a day on mainnet, 1000 and 500 a day on the testnet, where
   * XLM is free and nobody signs in, so that one network address cannot take them all.
   */
  BOWRN_MAX_OPEN: count.optional(),
  BOWRN_MAX_PER_DAY: count.optional(),
  /** Openings stop while 1.6 XLM costs more than this many USDC. */
  BOWRN_MAX_COST: z.union([z.literal("off"), amount]).default("0.23"),
  /** Openings stop when the sponsor has less spare XLM than this. */
  BOWRN_XLM_FLOOR: amount.default("20"),
  BOWRN_IDLE_SECONDS: count.default(30 * DAY),
  BOWRN_GRACE_SECONDS: count.default(DAY),
  BOWRN_TICK_MS: count.default(5_000),
});

export interface SignIn {
  appId: string;
  key: KeyObject;
  openTo: "invited" | "everyone";
}

export interface Config {
  networkName: "testnet" | "mainnet";
  network: Network;
  sponsor: Keypair;
  faucet: Keypair | undefined;
  bridge: Keypair | undefined;
  database: string;
  webOrigin: string | undefined;
  /** Undefined where nobody signs in, which only a testnet allows. */
  signIn: SignIn | undefined;
  isBehindProxy: boolean;
  limits: {
    requestsPerMinute: number;
    offersPerHour: number;
    openingsPerDay: number;
    testPaymentsPerDay: number;
    testPaymentsTotal: number;
  };
  backup:
    | { url: string; recipient: string; credentials: { accessKeyId: string; secretAccessKey: string } }
    | undefined;
  monitor: { pulseUrl: string; alarmUrl: string } | undefined;
  priceHorizon: string;
  host: string;
  port: number;
  maxOpen: number;
  maxPerDay: number;
  maxCost: string | undefined;
  xlmFloor: string;
  terms: Terms;
  tickMs: number;
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  // A line left empty in an environment file means the same as no line.
  const filled = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = shape.safeParse(filled);
  if (!parsed.success) throw new Error(`The configuration is not valid.\n${z.prettifyError(parsed.error)}`);
  const values = parsed.data;
  const signIn = readSignIn(values);
  const network = values.BOWRN_NETWORK === "mainnet" ? MAINNET : TESTNET;
  if (network === MAINNET) requireSafeForMainnet(values);

  const sponsor = readKey(values.BOWRN_SPONSOR_KEY_FILE);
  if (sponsor.publicKey() !== values.BOWRN_SPONSOR) {
    throw new Error("The key in BOWRN_SPONSOR_KEY_FILE does not belong to BOWRN_SPONSOR.");
  }
  return {
    networkName: values.BOWRN_NETWORK,
    network: { ...network, horizon: values.BOWRN_HORIZON ?? network.horizon },
    sponsor,
    faucet: values.BOWRN_FAUCET_KEY_FILE ? readKey(values.BOWRN_FAUCET_KEY_FILE) : undefined,
    bridge: values.BOWRN_BRIDGE_KEY_FILE ? readKey(values.BOWRN_BRIDGE_KEY_FILE) : undefined,
    database: values.BOWRN_DATABASE,
    webOrigin: values.BOWRN_WEB_ORIGIN,
    signIn,
    isBehindProxy: values.BOWRN_BEHIND_PROXY === "yes",
    limits: {
      requestsPerMinute: values.BOWRN_REQUESTS_PER_MINUTE,
      offersPerHour: values.BOWRN_OFFERS_PER_HOUR,
      openingsPerDay: values.BOWRN_OPENINGS_PER_DAY ?? (network === MAINNET ? 3 : 10),
      testPaymentsPerDay: values.BOWRN_TEST_PAYMENTS_PER_DAY,
      testPaymentsTotal: values.BOWRN_TEST_PAYMENTS_TOTAL,
    },
    backup: readBackup(values),
    monitor: readMonitor(values),
    priceHorizon: values.BOWRN_PRICE_HORIZON,
    host: values.BOWRN_HOST,
    port: values.BOWRN_PORT,
    maxOpen: values.BOWRN_MAX_OPEN ?? (network === MAINNET ? 50 : 1000),
    maxPerDay: values.BOWRN_MAX_PER_DAY ?? (network === MAINNET ? 20 : 500),
    maxCost: values.BOWRN_MAX_COST === "off" ? undefined : values.BOWRN_MAX_COST,
    xlmFloor: values.BOWRN_XLM_FLOOR,
    terms: {
      fee: "0.2500000",
      xlmReceived: "1.6000000",
      maxLeftUsdc: "0.2500000",
      maxLeftXlm: "1.0000000",
      idleSeconds: values.BOWRN_IDLE_SECONDS,
      graceSeconds: values.BOWRN_GRACE_SECONDS,
    },
    tickMs: values.BOWRN_TICK_MS,
  };
}

type Values = z.infer<typeof shape>;

function readSignIn(values: Values): SignIn | undefined {
  const { BOWRN_PRIVY_APP_ID: appId, BOWRN_PRIVY_PUBLIC_KEY: pem, BOWRN_OPEN_TO: openTo } = values;
  if (!appId && !pem) return undefined;
  if (!appId || !pem) throw new Error("BOWRN_PRIVY_APP_ID and BOWRN_PRIVY_PUBLIC_KEY belong together.");
  // Node would quietly derive the public key from a private one, which has no place here.
  if (pem.includes("PRIVATE")) throw new Error("BOWRN_PRIVY_PUBLIC_KEY holds a private key. Remove it.");
  const key = createPublicKey(pem.replaceAll("\\n", "\n"));
  if (key.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new Error("BOWRN_PRIVY_PUBLIC_KEY is not Privy's verification key.");
  }
  return { appId, key, openTo };
}

function readBackup(values: Values): Config["backup"] {
  const { BOWRN_BACKUP_URL: url, BOWRN_BACKUP_KEY_FILE: file, BOWRN_BACKUP_RECIPIENT: recipient } = values;
  if (!url && !file && !recipient) return undefined;
  if (!url || !file || !recipient) {
    throw new Error("BOWRN_BACKUP_URL, BOWRN_BACKUP_KEY_FILE and BOWRN_BACKUP_RECIPIENT belong together.");
  }
  if (recipient.startsWith("AGE-SECRET-KEY-")) {
    throw new Error(
      "BOWRN_BACKUP_RECIPIENT holds a secret key. Put its public half there, and keep it elsewhere.",
    );
  }
  try {
    new Encrypter().addRecipient(recipient);
  } catch {
    throw new Error("BOWRN_BACKUP_RECIPIENT is not a public age key.");
  }
  const [accessKeyId, secretAccessKey, ...rest] = readPrivateFile(file).split(":");
  if (!accessKeyId || !secretAccessKey || rest.length > 0) {
    throw new Error(`${file} has to hold an access key id and its secret, with a colon between them.`);
  }
  return { url: url.replace(/\/+$/, ""), recipient, credentials: { accessKeyId, secretAccessKey } };
}

function readMonitor({ BOWRN_PULSE_URL: pulse, BOWRN_ALARM_URL: alarm }: Values): Config["monitor"] {
  if (!pulse && !alarm) return undefined;
  if (!pulse || !alarm) throw new Error("BOWRN_PULSE_URL and BOWRN_ALARM_URL belong together.");
  const [pulseUrl, alarmUrl] = [pulse.replace(/\/+$/, ""), alarm.replace(/\/+$/, "")];
  if (pulseUrl === alarmUrl) throw new Error("BOWRN_PULSE_URL and BOWRN_ALARM_URL have to be two checks.");
  return { pulseUrl, alarmUrl };
}

/** On mainnet a stranger could use up the sponsor's money, and XLM has a price. */
function requireSafeForMainnet(values: Values) {
  const missing = [
    !values.BOWRN_PRIVY_APP_ID && "it needs a sign-in, so set BOWRN_PRIVY_APP_ID and BOWRN_PRIVY_PUBLIC_KEY",
    values.BOWRN_MAX_COST === "off" && "BOWRN_MAX_COST cannot be off",
    values.BOWRN_WEB_ORIGIN === "*" && "BOWRN_WEB_ORIGIN has to name one website",
    !values.BOWRN_BACKUP_URL && "it needs copies outside the server, so set BOWRN_BACKUP_URL",
    !values.BOWRN_PULSE_URL &&
      "someone has to hear when it fails, so set BOWRN_PULSE_URL and BOWRN_ALARM_URL",
    values.BOWRN_FAUCET_KEY_FILE && "there is no test money, so remove BOWRN_FAUCET_KEY_FILE",
    values.BOWRN_BRIDGE_KEY_FILE &&
      "transfers from another chain are for the testnet, so remove BOWRN_BRIDGE_KEY_FILE",
  ].filter(Boolean);
  if (missing.length > 0) throw new Error(`Mainnet is refused: ${missing.join("; ")}.`);
}

/** Reads a key. It never creates one: a new key in place of a lost one would strand every open address. */
function readKey(path: string): Keypair {
  const secret = readPrivateFile(path);
  if (!StrKey.isValidEd25519SecretSeed(secret)) throw new Error(`${path} holds no Stellar secret key.`);
  return Keypair.fromSecret(secret);
}

function readPrivateFile(path: string): string {
  if ((statSync(path).mode & 0o077) !== 0) throw new Error(`Other users can read ${path}. Run chmod 600.`);
  return readFileSync(path, "utf8").trim();
}
