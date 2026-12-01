import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests. The PHP backend is not part of this repo, so specs mock the
 * REST API in the browser (see e2e/mock-api.ts). Uses the locally installed
 * Google Chrome, so no browser download is needed.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 300_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
    headless: true,
    viewport: { width: 1600, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npx vite dev --port 3000",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
