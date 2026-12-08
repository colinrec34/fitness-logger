import { defineConfig, devices } from "@playwright/test";

// Browser tests against a real server + Postgres. Don't run `playwright test`
// directly: `npm run test:e2e` (e2e/run.mjs) starts the database and server
// this config points at, and stops them afterwards.
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3097);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${E2E_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    // Chromium at a phone's size (not WebKit, which isn't installed here).
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
});
