/**
 * Two things that are hard to judge from a normal screenshot:
 *   1. what the statement looks like on paper (print media, not screen)
 *   2. what the connection banner looks like when the clinic PC is unreachable
 *
 * Run: E2E_USERNAME=… E2E_PASSWORD=… node scripts/verify-print-and-banner.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.E2E_BASE_URL ?? "http://192.168.0.12:3000";
const OUT = "screenshots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();

await page.goto(`${BASE}/login`);
await page.getByLabel("Username").fill(process.env.E2E_USERNAME);
await page.getByLabel("Password").fill(process.env.E2E_PASSWORD);
await page.getByRole("button", { name: "Sign in" }).click();
await page.getByRole("heading", { name: "Today" }).waitFor({ timeout: 60_000 });

// ---- Statement, on screen then on paper -----------------------------------
await page.goto(`${BASE}/reports`);
await page.getByRole("tab", { name: "One patient's account" }).click();
await page.getByPlaceholder("Type the patient's name").fill("Vesagas");
await page.getByRole("button", { name: /Vesagas/ }).first().click();
await page.getByRole("button", { name: "Print this statement" }).waitFor({
  timeout: 30_000,
});
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/statement-screen.png` });
console.log("wrote statement-screen.png");

await page.emulateMedia({ media: "print" });
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/statement-print.png` });
console.log("wrote statement-print.png");

// A real PDF proves @page margins and pagination, not just the media query.
await page.pdf({ path: `${OUT}/statement.pdf`, format: "A4" });
console.log("wrote statement.pdf");
await page.emulateMedia({ media: "screen" });

// ---- Connection banner ----------------------------------------------------
await page.goto(`${BASE}/patients`);
await page.getByLabel("Search for a patient").waitFor({ timeout: 30_000 });
await page.route("**/api/**", (route) => route.abort("failed"));
await page.getByLabel("Search for a patient").fill("Cruz");
await page.getByText("Not connected to the clinic computer").waitFor({
  timeout: 20_000,
});
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/connection-banner.png` });
console.log("wrote connection-banner.png");

await browser.close();
