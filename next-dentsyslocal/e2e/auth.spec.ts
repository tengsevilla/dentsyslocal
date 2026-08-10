import { expect, test } from "@playwright/test";

/**
 * Route protection and the login screen. Nothing here needs the API to be up —
 * these assertions cover the layout-level gate and the client-side form, which
 * are the parts that break silently.
 */
test.describe("authentication gate", () => {
  test("an unauthenticated visitor is sent to the login page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: "Dentsys" }),
    ).toBeVisible();
  });

  for (const path of ["/patients", "/calendar", "/reports", "/patients/new"]) {
    test(`${path} is not reachable without a session`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test("the login form asks for both fields before it submits", async ({ page }) => {
    await page.goto("/login");

    // Scoped to the form: Next's route announcer is also role="alert".
    const formAlert = page.locator("form").getByRole("alert");

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert).toHaveText(/Please type your username/);

    const username = page.getByLabel("Username");
    await username.fill("someone");
    await expect(username).toHaveValue("someone");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(formAlert).toHaveText(/Please type your password/);
  });

  test("the password field is masked", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  });

  test("the password can be shown and hidden again", async ({ page }) => {
    await page.goto("/login");
    const password = page.getByLabel("Password");
    await password.fill("something");

    // Someone who cannot tell a typo from a wrong password needs to see it.
    await page.getByRole("button", { name: "Show" }).click();
    await expect(password).toHaveAttribute("type", "text");

    await page.getByRole("button", { name: "Hide" }).click();
    await expect(password).toHaveAttribute("type", "password");
  });

  test("what you type before the page finishes loading is not lost", async ({ page }) => {
    // Deliberately no wait for hydration: this is the window a real person hits
    // on a cold tablet, typing the moment the boxes appear. A controlled input
    // overwrites those characters with its own empty state on first render, and
    // the form then reports a username that is sitting there in plain sight.
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.getByLabel("Username").fill("someone");

    // Give hydration every chance to clobber it.
    await page.waitForTimeout(2500);
    await expect(page.getByLabel("Username")).toHaveValue("someone");

    // And the submit handler must see it too, not just the DOM: complaining
    // about the password proves the username was read.
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form").getByRole("alert")).toHaveText(
      /Please type your password/,
    );
  });

  test("being locked out does not read as a wrong password", async ({ page }) => {
    await page.goto("/login");

    // Faked rather than triggered: really tripping the limiter would lock the
    // account out for the rest of the suite.
    await page.route("**/api/auth/login", (route) =>
      route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          data: null,
          error: "Too many failed sign-in attempts",
        }),
      }),
    );

    // Assert the values stuck before submitting. These are controlled inputs,
    // so a fill that lands before hydration is silently reset to "" and the
    // form reports a missing username instead of exercising the lockout.
    const username = page.getByLabel("Username");
    const password = page.getByLabel("Password");
    await username.fill("someone");
    await expect(username).toHaveValue("someone");
    await password.fill("whatever");
    await expect(password).toHaveValue("whatever");

    await page.getByRole("button", { name: "Sign in" }).click();

    const alert = page.locator("form").getByRole("alert");
    await expect(alert).toContainText(/locked for a few minutes/);
    // The opposite advice — "try again" with no wait — is what keeps them locked out.
    await expect(alert).not.toContainText(/is not right/);
  });

  test("the Geist font is actually applied, not just downloaded", async ({ page }) => {
    await page.goto("/login");
    // `--font-sans` used to point at itself, so this silently fell back to the
    // generic stack while Geist was still being downloaded.
    const family = await page.evaluate(() =>
      getComputedStyle(document.body).fontFamily,
    );
    expect(family).toMatch(/Geist/i);
  });

  test("every form control is at least 16px", async ({ page }) => {
    await page.goto("/login");
    // Below 16px iOS zooms the page on focus, and shadcn's Input ships
    // `md:text-sm` which drops to 14px on a desktop-width screen.
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll("input, textarea, select")].map((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      ),
    );
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16);
  });

  test("no control on the login screen is an icon with no words", async ({ page }) => {
    await page.goto("/login");
    const unlabelled = await page.evaluate(() =>
      [...document.querySelectorAll("button, a")]
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .filter((el) => !(el.textContent ?? "").trim())
        .map((el) => el.outerHTML.slice(0, 120)),
    );
    expect(unlabelled).toEqual([]);
  });

  test("no access token is persisted to browser storage", async ({ page }) => {
    // The clinic PC is shared by several staff. A token that outlives the tab
    // is a walk-up session hijack, so this must stay empty whatever happens.
    await page.goto("/login");
    const stored = await page.evaluate(() => ({
      local: Object.keys(window.localStorage),
      session: Object.keys(window.sessionStorage),
    }));
    expect(stored.local).toHaveLength(0);
    expect(stored.session).toHaveLength(0);
  });
});
