import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/staging",
  testMatch: "**/*.staging.ts",
  reporter: "list",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  use: {
    ...devices["Desktop Chrome"],
    serviceWorkers: "block",
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
