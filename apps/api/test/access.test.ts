import { PERMIT_VERSION } from "@bowrn/sdk/protocol";
import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { networkOf } from "../src/access.ts";
import { readConfig } from "../src/config.ts";
import { Limiter } from "../src/limiter.ts";
import { createStorage } from "./support/outside.ts";
import {
  type Claims,
  PRIVATE_KEY,
  PUBLIC_KEY,
  sign,
  signIn,
  strangerKey,
  WITH_SIGN_IN,
} from "./support/privy.ts";
import { createWorld, LIMITS, PATIENT, until } from "./support/world.ts";

const EVERYONE = { ...PATIENT, ...WITH_SIGN_IN, BOWRN_OPEN_TO: "everyone" };

async function call(url: string, path: string, headers: Record<string, string>, body?: unknown) {
  const request = body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) };
  const response = await fetch(url + path, request);
  const { code, id } = (await response.json()) as { code?: string; id?: string };
  return { status: response.status, code, id };
}
const offerFor = (address: string) => ({ address, kind: "open", permitVersion: PERMIT_VERSION });

test.concurrent("one user's token never works for another user's address", async ({ onTestFinished }) => {
  const world = await createWorld(EVERYONE, { onTestFinished });
  const { url } = await world.start();
  const [mine, theirs] = [randomSigner(), randomSigner()];
  const me = await signIn({ id: "me", addresses: [mine.address] });
  const them = await signIn({ id: "them", addresses: [theirs.address] });
  const refused = { status: 403, code: "not_allowed" };

  const { id: offerId } = await call(url, "/v1/offers", me, offerFor(mine.address));
  expect(offerId).toBeDefined();
  expect(await call(url, "/v1/offers", them, offerFor(mine.address))).toMatchObject(refused);
  const accept = { address: mine.address, offerId, signatures: [] };
  expect(await call(url, "/v1/addresses", them, accept)).toMatchObject(refused);
  // Their own address does not make my offer theirs.
  const swapped = { ...accept, address: theirs.address };
  expect(await call(url, "/v1/addresses", them, swapped)).toMatchObject({ status: 409, code: "stale_offer" });

  await world.client(url, me).open({ signer: mine, limits: LIMITS });
  expect(await call(url, `/v1/addresses/${mine.address}`, them)).toMatchObject(refused);
  expect(await call(url, "/v1/test-payments", them, { address: mine.address })).toMatchObject(refused);
  expect(await call(url, `/v1/addresses/${mine.address}`, me)).toMatchObject({ status: 200 });
  expect(world.look((store) => store.loanOf(mine.address)?.userId)).toBe("me");
});

test.concurrent("a token that Privy did not sign for this app and this moment is refused", async ({
  onTestFinished,
}) => {
  const world = await createWorld(EVERYONE, { onTestFinished });
  const { url } = await world.start();
  const { address } = randomSigner();
  const good = { id: "me", addresses: [address] };
  const attempt = (headers: Record<string, string>) => call(url, "/v1/offers", headers, offerFor(address));
  const signedOut = { status: 401, code: "signed_out" };

  const bad: Partial<Claims>[] = [
    { key: strangerKey },
    { audience: "another-app" },
    { issuer: "privy.example" },
    { expiresIn: -60 },
    // The public key is known to everyone, so it must not work as a shared secret.
    { algorithm: "HS256", key: new TextEncoder().encode(PUBLIC_KEY) },
  ];
  for (const change of bad)
    expect(await attempt(await signIn({ ...good, ...change }))).toMatchObject(signedOut);

  const tokens = await signIn(good);
  const { authorization, "privy-id-token": identity } = tokens;
  const [, payload = ""] = identity.split(".");
  const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${payload}.`;
  const other = await signIn({ ...good, id: "them" });
  for (const headers of [
    {},
    { authorization },
    { "privy-id-token": identity },
    { ...tokens, "privy-id-token": none },
    { ...tokens, "privy-id-token": other["privy-id-token"] },
    { ...tokens, "privy-id-token": authorization.slice(7) },
    { ...tokens, "privy-id-token": await sign(good, "not a list") },
  ] as Record<string, string>[]) {
    expect(await attempt(headers)).toMatchObject(signedOut);
  }
  expect(await attempt(tokens)).toMatchObject({ status: 200 });
});

test.concurrent("a user has one address, even with twenty requests at once", async ({ onTestFinished }) => {
  const world = await createWorld(EVERYONE, { onTestFinished });
  const { url } = await world.start();
  const signers = [randomSigner(), randomSigner()] as const;
  const tokens = await signIn({ id: "me", addresses: signers.map(({ address }) => address) });
  const bowrn = world.client(url, tokens);
  await Promise.allSettled(
    Array.from({ length: 20 }, (_, i) => bowrn.open({ signer: signers[i % 2 ? 1 : 0], limits: LIMITS })),
  );
  expect(world.look((store) => store.places(0))).toEqual({ open: 1, recent: 1 });
  expect(world.ledger.coveredBy(world.sponsor.publicKey())).toHaveLength(1);
});

test.concurrent("only invited people open, and an open address needs no invitation", async ({
  onTestFinished,
}) => {
  const world = await createWorld({ ...WITH_SIGN_IN, BOWRN_GRACE_SECONDS: "600" }, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  const tokens = await signIn({ id: "me", addresses: [signer.address], email: "Me@Example.com" });
  const bowrn = world.client(url, tokens);
  await expect(bowrn.open({ signer, limits: LIMITS })).rejects.toMatchObject({ code: "not_invited" });
  world.look((store) => store.invite("me@example.com", 0));
  const account = await bowrn.open({ signer, limits: LIMITS });
  world.look((store) => store.uninvite("me@example.com"));
  await until(async () => (await account.status()).state === "frozen");
  await bowrn.restore({ signer, limits: LIMITS });
  world.ledger.deposit(signer.address, "5");
  expect((await account.waitUntilActive()).state).toBe("active");
});

test.concurrent("openings from one network are limited, across a restart", async ({ onTestFinished }) => {
  const settings = { ...PATIENT, BOWRN_OPENINGS_PER_DAY: "2", BOWRN_BEHIND_PROXY: "yes" };
  const world = await createWorld(settings, { onTestFinished });
  const from = (url: string, forwarded: string) =>
    world.client(url, { "x-forwarded-for": forwarded }).open({ signer: randomSigner(), limits: LIMITS });
  const first = await world.start();
  await from(first.url, "203.0.113.7");
  await from(first.url, "203.0.113.7");
  await first.stop();
  const { url } = await world.start();
  // What the caller writes comes first. The proxy's own entry is the last one.
  const refused = await from(url, "198.51.100.1, 203.0.113.7").catch((error) => error);
  expect(refused).toMatchObject({ code: "rate_limited" });
  // The older of the two makes room a day after it opened.
  const wait = refused.retryAt.getTime() - Date.now();
  expect(wait).toBeGreaterThan(86_400_000 - 120_000);
  expect(wait).toBeLessThanOrEqual(86_400_000);
  await from(url, "203.0.113.8");

  expect(JSON.stringify(world.look((store) => store.covered()))).not.toContain("203.0.113");
  world.look((store) => store.forgetOrigins(Math.floor(Date.now() / 1000)));
  expect(world.look((store) => store.covered().map(({ origin }) => origin))).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});

test.concurrent("a forwarded address counts for nothing without a proxy", async ({ onTestFinished }) => {
  const world = await createWorld({ ...PATIENT, BOWRN_OPENINGS_PER_DAY: "1" }, { onTestFinished });
  const { url } = await world.start();
  const from = (forwarded: string) =>
    world.client(url, { "x-forwarded-for": forwarded }).open({ signer: randomSigner(), limits: LIMITS });
  await from("203.0.113.7");
  await expect(from("203.0.113.8")).rejects.toMatchObject({ code: "rate_limited" });
});

test.concurrent("offers are limited for each user", async ({ onTestFinished }) => {
  const world = await createWorld({ ...EVERYONE, BOWRN_OFFERS_PER_HOUR: "2" }, { onTestFinished });
  const { url } = await world.start();
  const ask = async (id: string) => {
    const { address } = randomSigner();
    return (await call(url, "/v1/offers", await signIn({ id, addresses: [address] }), offerFor(address)))
      .status;
  };
  expect([await ask("a"), await ask("a"), await ask("a")]).toEqual([200, 200, 429]);
  // Four from one network, whoever signs in.
  expect([await ask("b"), await ask("b"), await ask("c")]).toEqual([200, 200, 429]);
});

test.concurrent("too many requests are refused, and monitors still get through", async ({
  onTestFinished,
}) => {
  const settings = { BOWRN_REQUESTS_PER_MINUTE: "3", BOWRN_WEB_ORIGIN: "https://app.example" };
  const world = await createWorld(settings, { onTestFinished });
  const { url } = await world.start();
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await fetch(`${url}/v1/status`)).status);
  expect(statuses).toEqual([200, 200, 200, 429]);
  expect((await fetch(`${url}/healthz`)).status).toBe(200);
  const preflight = await fetch(`${url}/v1/offers`, { method: "OPTIONS" });
  expect(preflight.headers.get("access-control-allow-headers")).toMatch(/authorization.*privy-id-token/);
});

test.concurrent("the log names no user, email or token", async ({ onTestFinished }) => {
  const world = await createWorld(EVERYONE, { onTestFinished });
  const { url } = await world.start();
  const signer = randomSigner();
  const tokens = await signIn({ id: "did:privy:me", addresses: [signer.address], email: "me@example.com" });
  await world.client(url, tokens).open({ signer, limits: LIMITS });
  await call(url, "/v1/offers", { authorization: "Bearer wrong" }, offerFor(signer.address));
  world.ledger.deposit(signer.address, "5");
  await until(() => world.lines.some((line) => line.includes("loan.active")));
  expect(world.lines.join("\n")).not.toMatch(/did:privy|example\.com|eyJ|127\.0\.0\.1/);
});

test.concurrent("mainnet needs a sign-in, a price limit, copies and a monitor", async ({
  onTestFinished,
}) => {
  const { env, folder } = await createWorld({}, { onTestFinished });
  const { storage, settings } = await createStorage(folder);
  onTestFinished(() => storage.stop());
  const outside = {
    ...settings,
    BOWRN_PULSE_URL: "https://example.com/id",
    BOWRN_ALARM_URL: "https://example.com/alarm",
  };
  const { BOWRN_FAUCET_KEY_FILE: _, ...mainnet } = { ...env, ...outside, BOWRN_NETWORK: "mainnet" };
  const read = (change: Record<string, string>) => () => readConfig({ ...mainnet, ...change });
  expect(read({})).toThrow(/needs a sign-in/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_MAX_COST: "off" })).toThrow(/MAX_COST/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_FAUCET_KEY_FILE: "x" })).toThrow(/no test money/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_PULSE_URL: "", BOWRN_ALARM_URL: "" })).toThrow(/has to hear/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_ALARM_URL: "" })).toThrow(/belong together/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_ALARM_URL: "https://example.com/id/" })).toThrow(/two checks/);
  const noCopies = { BOWRN_BACKUP_URL: "", BOWRN_BACKUP_KEY_FILE: "", BOWRN_BACKUP_RECIPIENT: "" };
  expect(read({ ...WITH_SIGN_IN, ...noCopies })).toThrow(/copies outside/);
  expect(read({ BOWRN_PRIVY_APP_ID: "x" })).toThrow(/belong together/);
  expect(read({ ...WITH_SIGN_IN, BOWRN_PRIVY_PUBLIC_KEY: PRIVATE_KEY })).toThrow(/private key/);
  const oneLine = PUBLIC_KEY.trim().replaceAll("\n", "\\n");
  expect(read({ ...WITH_SIGN_IN, BOWRN_PRIVY_PUBLIC_KEY: oneLine })()).toMatchObject({
    networkName: "mainnet",
    network: { passphrase: "Public Global Stellar Network ; September 2015" },
    signIn: { openTo: "invited" },
  });
});

test("one home is one network", () => {
  expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(networkOf("2001:db8:1:2:aaaa::1")).toBe(networkOf("2001:0db8:1:2::9"));
  expect(networkOf("2001:db8::1")).toBe(networkOf("2001:db8:0:0:5::"));
  expect(networkOf("2001:db8:1:2::1")).not.toBe(networkOf("2001:db8:1:3::1"));
});

test("a limit starts again when its time is over", () => {
  const limiter = new Limiter();
  expect(limiter.take("a", 1, 60, 0)).toBeUndefined();
  // Refused, with the time when the next one is free.
  expect(limiter.take("a", 1, 60, 59)).toBe(60);
  expect(limiter.take("b", 1, 60, 59)).toBeUndefined();
  expect(limiter.take("a", 1, 60, 60)).toBeUndefined();
});
