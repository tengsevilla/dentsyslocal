import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

/**
 * Most tests run against the LAN address, not localhost, deliberately: that is
 * how every device in the clinic except the PC itself reaches the app, and a
 * suite that only ever drives localhost would miss it breaking.
 *
 * The `origin-parity` project deliberately runs on localhost instead, because
 * the login loop only appears when the page origin and the API host differ.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? "http://192.168.0.12:3000";
const ALT_ORIGIN_URL = process.env.E2E_ALT_URL ?? "http://localhost:3000";

const STORAGE_STATE = path.join(__dirname, "playwright", ".auth", "user.json");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  outputDir: "./test-results",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },

    // Signed-out behaviour: the route gate and the login form.
    {
      name: "anonymous",
      testMatch: /auth\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },

    // Signed-in behaviour, reusing the one session created by `setup`.
    {
      name: "signed-in",
      testMatch: /patients\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], storageState: STORAGE_STATE },
    },

    // Same app, second origin. Signs in on its own rather than reusing the
    // saved session, because the session is exactly what is under test.
    {
      name: "origin-parity",
      testMatch: /origin-parity\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], baseURL: ALT_ORIGIN_URL },
    },

    // The clinic's actual device. Layout regressions show up here first.
    {
      name: "tablet",
      testMatch: /auth\.spec\.ts/,
      use: { ...devices["iPad (gen 7)"] },
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
