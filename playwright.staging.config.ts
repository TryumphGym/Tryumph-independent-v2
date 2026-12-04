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
    ...(process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]
      ? {
          launchOptions: {
            executablePath: process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"],
          },
        }
      : {}),
    ...(process.env["TRYUMPH_STAGING_PROXY"]
      ? { proxy: { server: process.env["TRYUMPH_STAGING_PROXY"] } }
      : {}),
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
