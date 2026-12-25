import { defineConfig } from "vitest/config";

const conditions = ["bowrn-source"];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: { include: ["{packages,apps}/*/test/**/*.test.ts"], testTimeout: 30_000 },
});
