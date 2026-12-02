import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:43178";
const executablePath = process.env["PLAYWRIGHT_CHROMIUM_EXECUTABLE"];

const chromiumOptions = executablePath
  ? { launchOptions: { executablePath } }
  : {};

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  forbidOnly: Boolean(process.env["CI"]),
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...chromiumOptions },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], ...chromiumOptions },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 43178 --strictPort",
    url: baseURL,
    env: {
      TRYUMPH_LOCAL_QA: "1",
      VITE_SUPABASE_URL: "http://127.0.0.1:43179",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_qa",
      VITE_POSTHOG_KEY: "",
      VITE_STRIPE_PUBLISHABLE_KEY: "",
    },
    timeout: 120_000,
  },
});
