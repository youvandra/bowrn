import { expect, test } from "vitest";
import { randomSigner } from "../../../packages/sdk/test/support/world.ts";
import type { SendKind } from "../src/store.ts";
import { createWorld, LIMITS, PATIENT, type Running, until, type World } from "./support/world.ts";

/** Unused, but paused for long enough to restore it. */
const SLOW_CLOSE = { BOWRN_GRACE_SECONDS: "600" };

interface Story {
  settings?: Record<string, string>;
  /** Brings the address to the point where the send happens. */
  before?: (world: World, address: string) => void;
  end: "active" | "closed";
  xlm?: bigint;
}
const STORIES: Record<Exclude<SendKind, "settle" | "expire" | "bury">, Story> = {
  open: { settings: PATIENT, end: "active", xlm: 16_000_000n },
  repay: { settings: PATIENT, end: "active", xlm: 16_000_000n },
  restore: { settings: SLOW_CLOSE, end: "active", xlm: 16_000_000n },
  freeze: { end: "closed" },
  topup: { end: "closed" },
  close: { end: "closed" },
  // 1.2 XLM is on the address and 0.5 is added. Added twice, it would hold 2.2.
  handover: {
    before: ({ ledger }, address) => ledger.giveXlm(address, "1.2"),
    end: "active",
    xlm: 17_000_000n,
  },
  refund: { end: "closed" },
};
const MOMENTS = ["arrived", "applied", "answered"] as const;
const cases = (Object.keys(STORIES) as (keyof typeof STORIES)[]).flatMap((kind) =>
  MOMENTS.map((moment) => ({ kind, moment })),
);

// Real processes and a real SIGKILL, so only what reached the disk is left.
test.concurrent.for(cases)(
  "killed when a $kind has $moment",
  async ({ kind, moment }, { onTestFinished }) => {
    const { settings, before, end, xlm } = STORIES[kind];
    const world = await createWorld(settings, { onTestFinished });
    const { ledger, horizon, sponsor } = world;
    const signer = randomSigner();
    const { address } = signer;
    let service: Running = await world.spawn();
    let kills = 0;
    let dead: Promise<void> | undefined;
    horizon.fate = (sent) => (sent === kind && moment === "arrived" && kills === 0 ? "before" : "normal");
    if (kind === "refund") ledger.onMerge = () => ledger.giveXlm(address, "2");
    horizon.onSubmit = (sent, now) => {
      if (sent !== kind || now !== moment || kills > 0) return;
      kills++;
      dead = service.kill();
    };
    const sponsorUsdc = async () => (await ledger.account(sponsor.publicKey()))?.usdc?.balance ?? 0n;
    const usdcAtStart = await sponsorUsdc();

    /** Repeats what the customer's program does, over every restart. */
    const insist = <T>(job: () => Promise<T>) =>
      until(async () => {
        if (dead) {
          await dead;
          dead = undefined;
          service = await world.spawn();
        }
        return job().then(
          () => true,
          () => false,
        );
      });
    const status = () =>
      world
        .client(service.url)
        .connect({ signer })
        .then((account) => account.status());

    await insist(() => world.client(service.url).open({ signer, limits: LIMITS }));
    before?.(world, address);
    if (kind === "restore") {
      await insist(async () => expect((await status()).state).toBe("frozen"));
      await insist(async () => {
        if ((await status()).state === "frozen")
          await world.client(service.url).restore({ signer, limits: LIMITS });
      });
    }
    if (end === "active" && kind !== "handover") ledger.deposit(address, "5");
    await insist(async () => expect((await status()).state).toBe(end));
    if (kind === "refund")
      await insist(async () => expect(world.look((store) => store.owedRefunds())).toEqual([]));

    expect(kills).toBe(1);
    expect(world.look((store) => store.pendingSends())).toEqual([]);
    expect(ledger.coveredBy(sponsor.publicKey())).toEqual([]);
    expect((await ledger.account(address))?.xlm).toBe(xlm);
    // The fee was earned once, or everything added for the closing came back.
    const earned = end === "active" && kind !== "handover" ? 2_500_000n : 0n;
    expect((await sponsorUsdc()) - usdcAtStart).toBe(earned);
    expect(ledger.setAside).toHaveLength(kind === "refund" ? 1 : 0);
  },
);
