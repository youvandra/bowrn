import { PERMIT_VERSION } from "@bowrn/sdk/protocol";
import { describe, expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import { createOpened, createWorld, PATIENT } from "./support/world.ts";

describe("an address that is used", () => {
  test("the first deposit pays the fee, and the permits are gone", async () => {
    const world = await createOpened(PATIENT);
    const { account, bowrn, address } = world;
    expect(await account.status()).toMatchObject({ state: "waiting", usdc: "0.0000000" });
    await bowrn.sendTestUsdc(address);
    expect(await account.waitUntilActive()).toMatchObject({ usdc: "4.7500000", xlm: "1.6000000" });
    expect((await account.status()).events.map(({ kind }) => kind)).toEqual([
      "address.opened",
      "address.activated",
    ]);
    expect(world.look((store) => store.permits(1))).toEqual([]);
    const { reserves } = await (await fetch(`${world.service.url}/v1/status`)).json();
    expect(reserves).toEqual({ covered: 0, active: 1, closed: 0 });
  });

  test("small deposits add up to the fee", async () => {
    const { ledger, address, stateIs } = await createOpened(PATIENT);
    ledger.deposit(address, "0.1");
    ledger.deposit(address, "0.1499999");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect((await ledger.account(address))?.sponsoredEntries).toBe(3);
    ledger.deposit(address, "0.0000001");
    await stateIs("active");
  });
});

test("other people's signatures and offers are refused", async () => {
  const world = await createWorld();
  const { url } = await world.start();
  const post = async (path: string, body: unknown) => {
    const response = await fetch(url + path, { method: "POST", body: JSON.stringify(body) });
    return { status: response.status, body: (await response.json()) as { id: string; code: string } };
  };
  const [mine, theirs] = [randomSigner().address, randomSigner().address];
  const { body: offer } = await post("/v1/offers", {
    address: mine,
    kind: "open",
    permitVersion: PERMIT_VERSION,
  });
  const stolen = await post("/v1/addresses", { address: theirs, offerId: offer.id, signatures: [] });
  expect(stolen).toMatchObject({ status: 409, body: { code: "stale_offer" } });
  const unsigned = await post("/v1/addresses", { address: mine, offerId: offer.id, signatures: [] });
  expect(unsigned).toMatchObject({ status: 400, body: { code: "bad_signature" } });
  const old = await post("/v1/offers", { address: mine, kind: "open", permitVersion: 1 });
  expect(old).toMatchObject({ status: 400, body: { code: "sdk_outdated" } });
  expect(await post("/v1/offers", { address: "me" })).toMatchObject({
    status: 400,
    body: { code: "bad_request" },
  });
  expect(await post("/v1/offers", "x".repeat(20_000))).toMatchObject({ status: 400 });
  expect((await fetch(`${url}/v1/addresses/${mine}`)).status).toBe(404);
  expect((await fetch(`${url}/constructor`)).status).toBe(404);
  expect(world.look((store) => store.places(0))).toEqual({ open: 0, recent: 0 });
});
