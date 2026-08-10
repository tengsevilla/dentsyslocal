/**
 * The sign-in screen at the three widths it actually gets used at, in both
 * themes. No login needed — this page is the signed-out state.
 *
 * Run: node scripts/login-screenshots.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.E2E_BASE_URL ?? "http://192.168.0.12:3000";
const OUT = "screenshots";
mkdirSync(OUT, { recursive: true });

const SIZES = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 820, height: 1180 },
  { name: "phone", width: 390, height: 844 },
];

const browser = await chromium.launch();

for (const theme of ["light", "dark"]) {
  for (const size of SIZES) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      colorScheme: theme,
    });
    const page = await context.newPage();

    // Land once so localStorage has an origin, set the choice, then reload.
    await page.goto(`${BASE}/login`);
    await page.evaluate((t) => localStorage.setItem("theme", t), theme);
    await page.reload();
    await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(700);

    const file = `${OUT}/login-${size.name}-${theme}.png`;
    await page.screenshot({ path: file });
    console.log("wrote", file);

    // The two states that are easy to get wrong and impossible to see in a
    // screenshot of an empty form.
    if (size.name === "desktop") {
      await page.getByLabel("Password").fill("not-the-password");
      await page.getByRole("button", { name: "Show" }).click();
      await page.getByLabel("Username").fill("ruthbuhat");
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/login-shown-password-${theme}.png` });
      console.log("wrote", `${OUT}/login-shown-password-${theme}.png`);

      await page.route("**/api/auth/login", (route) =>
        route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({ data: null, error: "Too many failed sign-in attempts" }),
        }),
      );
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("alert").last().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/login-locked-out-${theme}.png` });
      console.log("wrote", `${OUT}/login-locked-out-${theme}.png`);
    }

    await context.close();
  }
}

await browser.close();
