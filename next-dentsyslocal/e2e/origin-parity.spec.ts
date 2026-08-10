import { expect, test } from "@playwright/test";

/**
 * The login loop the clinic hit, pinned down.
 *
 * This project runs against `http://localhost:3000` while the rest of the suite
 * runs against the LAN address. That difference is the entire point: with the
 * API address baked in, signing in from any origin other than the pinned one
 * left the browser refusing to attach the `sameSite=lax` refresh cookie. The
 * sign-in itself worked, the refresh right after it came back 401, and the app
 * bounced back to `/login` — over and over.
 *
 * Every other test in this suite runs on one origin, so none of them can see
 * it. This one can.
 */
const USERNAME = process.env.E2E_USERNAME;
const PASSWORD = process.env.E2E_PASSWORD;

test.describe("signing in from a host other than the pinned one", () => {
  test.skip(
    !USERNAME || !PASSWORD,
    "Set E2E_USERNAME and E2E_PASSWORD to run the signed-in flow.",
  );

  test("a session survives a reload on localhost", async ({ page }) => {
    test.setTimeout(90_000);

    await page.goto("/login");

    const username = page.getByLabel("Username");
    const password = page.getByLabel("Password");
    await username.fill(USERNAME!);
    await expect(username).toHaveValue(USERNAME!);
    await password.fill(PASSWORD!);
    await expect(password).toHaveValue(PASSWORD!);

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({
      timeout: 45_000,
    });

    // The reload is what exposed it: the access token is memory-only, so a
    // refresh has to be traded for a new one, and that is the request the
    // cookie was missing from.
    await page.reload();

    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({
      timeout: 45_000,
    });
    await expect(page).not.toHaveURL(/\/login/);

    // And again — the loop was not a one-off first-load effect.
    await page.goto("/patients");
    await expect(page.getByLabel("Search for a patient")).toBeVisible({
      timeout: 45_000,
    });
    await expect(page).not.toHaveURL(/\/login/);
  });

  test("the API it talks to is on the same host as the page", async ({ page }) => {
    const apiHosts = new Set<string>();
    page.on("request", (request) => {
      const url = request.url();
      if (url.includes("/api/")) apiHosts.add(new URL(url).hostname);
    });

    await page.goto("/login");
    await page.waitForTimeout(2500);

    // A hard-coded host would show up here as 192.168.0.12 while the page is
    // being served from localhost — which is exactly the cookie mismatch.
    expect([...apiHosts]).toEqual(["localhost"]);
  });
});
