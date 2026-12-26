import { defineConfig, devices } from "@playwright/test";

// Chrome starts in a second. When it hangs, the test fails early instead of after three minutes.
const launchOptions = { timeout: 20_000 };
const chrome = { ...devices["Desktop Chrome"], channel: "chrome", launchOptions };
const out = "../../node_modules/.cache/bowrn-web";
/** Made-up settings, built into a folder of their own so they can never be deployed. */
const env = {
  VITE_BOWRN_NETWORK: "testnet",
  VITE_BOWRN_API: "http://localhost:4173/api",
  VITE_BOWRN_SPONSOR: "GBNARFJKH5YXYDRLHFNWK64CTC7MGBENSFXYZX6A6OBXVEDF7ULBQZQP",
  VITE_PRIVY_APP_ID: "",
  VITE_KEY_EXPORT: "no",
  VITE_SITE: "http://localhost:5173",
  VITE_SUPPORT_EMAIL: "",
};

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  outputDir: "../../node_modules/.cache/playwright",
  fullyParallel: true,
  use: { baseURL: "http://localhost:4173", timezoneId: "UTC" },
  projects: [
    { name: "desktop", use: { ...chrome, viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { ...chrome, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } },
    {
      name: "narrow",
      testMatch: "screens.spec.ts",
      use: { ...chrome, viewport: { width: 320, height: 640 } },
    },
    {
      name: "middle",
      testMatch: "screens.spec.ts",
      use: { ...chrome, viewport: { width: 640, height: 800 } },
    },
  ],
  webServer: {
    command: `npx vite build --outDir ${out} --emptyOutDir && npx vite preview --outDir ${out} --port 4173 --strictPort`,
    url: "http://localhost:4173",
    env,
    reuseExistingServer: false,
  },
});
