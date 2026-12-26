import type { AddressInfo } from "node:net";
import { pause } from "@bowrn/sdk/protocol";
import { Access } from "./access.ts";
import { Backup } from "./backup.ts";
import { Bridge } from "./bridge.ts";
import { circleRails } from "./cctp.ts";
import { horizonChain } from "./chain.ts";
import type { Config } from "./config.ts";
import { Desk } from "./desk.ts";
import { Faucet } from "./faucet.ts";
import { createApi } from "./http.ts";
import { type Log, reasonOf } from "./log.ts";
import { Pulse } from "./pulse.ts";
import { type Identity, lockDatabase, Store } from "./store.ts";

const MAX_PAUSE_MS = 60_000;
const BRIDGE_MS = 2_500;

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
  const pulse = config.monitor ? new Pulse(config.monitor, store, log) : undefined;
  const faucet =
    config.faucet && new Faucet({ key: config.faucet, network: config.network, ledger: chain, store, log });
  const bridge =
    config.bridge &&
    new Bridge({
      rails: circleRails(config.bridge, config.network),
      ledger: chain,
      payer: config.bridge.publicKey(),
      store,
      log,
    });
  const server = createApi({ config, access: new Access(config, store), desk, faucet, bridge, log });

  let running = true;
  let stopWaiting: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => (stopWaiting = resolve));
  const repeat = async (every: number, job: () => Promise<void>) => {
    let failures = 0;
    while (running) {
      try {
        await job();
        failures = 0;
      } catch (error) {
        failures++;
        log("cycle.failed", { failures, reason: reasonOf(error) });
      }
      const wait = Math.min(MAX_PAUSE_MS, every * 2 ** Math.min(failures, 10));
      await Promise.race([pause(wait), stopped]);
    }
  };
  const loops = [
    repeat(config.tickMs, async () => {
      await desk.cycle();
      await pulse?.beat(Date.now() / 1000);
    }),
    // On its own, so a slow answer from Circle never holds up an address.
    bridge && repeat(BRIDGE_MS, () => bridge.cycle()),
  ];

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, resolve);
  });
  const { port } = server.address() as AddressInfo;
  log("service.started", { network: config.networkName, port });

  const stop = async () => {
    running = false;
    stopWaiting();
    const closed = new Promise((resolve) => server.close(resolve));
    server.closeIdleConnections();
    await Promise.all(loops);
    await desk.idle();
    server.closeAllConnections();
    await closed;
    store.close();
    lock.close();
    log("service.stopped");
  };
  return { port, stop };
}
