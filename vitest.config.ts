import { defineConfig } from "vitest/config";

const conditions = ["bowrn-source"];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    include: ["{packages,apps}/*/test/**/*.test.ts"],
    testTimeout: 30_000,
    // The tests start services of their own against a fast ledger. With every core taken, offers run out mid-test.
    maxWorkers: "40%",
    maxConcurrency: 3,
  },
});
