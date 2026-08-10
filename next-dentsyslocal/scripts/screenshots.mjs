/**
 * Captures every page in both themes so the two can be compared side by side.
 *
 * Logs in exactly once — `/auth` is rate limited, and a script that signs in per
 * page locks itself out.
 *
 * Run: E2E_USERNAME=… E2E_PASSWORD=… node scripts/screenshots.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.E2E_BASE_URL ?? "http://192.168.0.12:3000";
const OUT = "screenshots";

const PAGES = [
  { name: "overview", path: "/" },
  { name: "patients", path: "/patients" },
  { name: "record", path: "/patients/12949" },
  { name: "calendar", path: "/calendar" },
  { name: "reports", path: "/reports" },
];

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await context.newPage();

await page.goto(`${BASE}/login`);
await page.getByLabel("Username").fill(process.env.E2E_USERNAME);
await page.getByLabel("Password").fill(process.env.E2E_PASSWORD);
await page.getByRole("button", { name: "Sign in" }).click();
await page.getByRole("heading", { name: "Today" }).waitFor({ timeout: 60_000 });

for (const theme of ["light", "dark"]) {
  // Drive next-themes through its own storage key so the run does not depend on
  // clicking the control, which is tested separately.
  await page.evaluate((t) => localStorage.setItem("theme", t), theme);

  for (const target of PAGES) {
    await page.goto(`${BASE}${target.path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1200);
    const file = `${OUT}/${target.name}-${theme}.png`;
    await page.screenshot({ path: file });
    console.log("wrote", file);
  }
}

await browser.close();
