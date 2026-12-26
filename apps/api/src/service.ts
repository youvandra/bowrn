import type { AddressInfo } from "node:net";
import { pause } from "@bowrn/sdk/protocol";
import { Access } from "./access.ts";
import { Backup } from "./backup.ts";
import { horizonChain } from "./chain.ts";
import type { Config } from "./config.ts";
import { Desk } from "./desk.ts";
import { Faucet } from "./faucet.ts";
import { createApi } from "./http.ts";
import { type Log, reasonOf } from "./log.ts";
import { Pulse } from "./pulse.ts";
import { type Identity, lockDatabase, Store } from "./store.ts";

const MAX_PAUSE_MS = 60_000;

export const identityOf = ({ networkName, network, sponsor }: Config): Identity => ({
  network: networkName,
  sponsor: sponsor.publicKey(),
  issuer: network.usdc.issuer ?? "",
});

/** Starts everything and returns how to stop it. */
export async function startService(
  config: Config,
  log: Log,
): Promise<{ port: number; stop: () => Promise<void> }> {
  const lock = lockDatabase(config.database);
  const store = Store.open(config.database, identityOf(config));
  const chain = horizonChain(config.network);
  const backup = config.backup && new Backup(config.backup, config.database, store, log);
  const desk = new Desk({ config, store, chain, backup, log });
  const pulse = config.pulseUrl ? new Pulse(config.pulseUrl, store, log) : undefined;
  const faucet =
    config.faucet && new Faucet({ key: config.faucet, network: config.network, ledger: chain, store, log });
  const server = createApi({ config, access: new Access(config, store), desk, faucet, log });

  let running = true;
  let wake: () => void = () => undefined;
  const loop = (async () => {
    let failures = 0;
    while (running) {
      try {
        await desk.cycle();
        await pulse?.beat(Date.now() / 1000);
        failures = 0;
      } catch (error) {
        failures++;
        log("cycle.failed", { failures, reason: reasonOf(error) });
      }
      const wait = Math.min(MAX_PAUSE_MS, config.tickMs * 2 ** Math.min(failures, 10));
      await Promise.race([pause(wait), new Promise<void>((resolve) => (wake = resolve))]);
    }
  })();

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, resolve);
  });
  const { port } = server.address() as AddressInfo;
  log("service.started", { network: config.networkName, port });

  const stop = async () => {
    running = false;
    wake();
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeIdleConnections();
    await loop;
    await desk.idle();
    server.closeAllConnections();
    await closed;
    store.close();
    lock.close();
    log("service.stopped");
  };
  return { port, stop };
}
