import { expect, test as setup } from "@playwright/test";
import { STORAGE_STATE } from "./storage-state";

/**
 * Signs in once and saves the refresh cookie for every signed-in spec to reuse.
 *
 * This is not just a speed optimisation: `/auth` is rate limited, so a suite
 * that logs in per test trips the limiter and fails for a reason that has
 * nothing to do with the code under test.
 */
setup("authenticate", async ({ page }) => {
  // The default 30s test timeout has to cover the login round trip plus the
  // dev server's first compile of the overview route.
  setup.setTimeout(120_000);

  const username = process.env.E2E_USERNAME;
  const password = process.env.E2E_PASSWORD;
  setup.skip(
    !username || !password,
    "Set E2E_USERNAME and E2E_PASSWORD to run the signed-in specs.",
  );

  await page.goto("/login");

  // Assert the values stuck: these are controlled inputs, so a fill that lands
  // before hydration is reset to "" and the sign-in fails for a reason that has
  // nothing to do with the credentials.
  const usernameField = page.getByLabel("Username");
  const passwordField = page.getByLabel("Password");
  await usernameField.fill(username!);
  await expect(usernameField).toHaveValue(username!);
  await passwordField.fill(password!);
  await expect(passwordField).toHaveValue(password!);

  await page.getByRole("button", { name: "Sign in" }).click();

  // Generous: this is the first request to hit the dev server, so it pays for
  // the route's initial compile as well as the round trip.
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({
    timeout: 30_000,
  });

  await page.context().storageState({ path: STORAGE_STATE });
});
