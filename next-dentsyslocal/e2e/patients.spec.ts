import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { STORAGE_STATE } from "./storage-state";

/**
 * The signed-in flow: patient list → server-side search → open a record.
 *
 * These share ONE browser context for the whole file, on purpose.
 *
 * The refresh token rotates on every use. Each fresh context loaded from the
 * saved storage state would present the same original cookie, and only the
 * first would win — the rest would be logged out mid-test for a reason that has
 * nothing to do with the code under test. One context means one refresh chain,
 * which is also what a real member of staff on a tablet actually is.
 */
test.describe.configure({ mode: "serial" });

test.describe("patient search and records", () => {
  test.skip(
    !process.env.E2E_USERNAME || !process.env.E2E_PASSWORD,
    "Set E2E_USERNAME and E2E_PASSWORD to run the signed-in flow.",
  );

  let context: BrowserContext;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ storageState: STORAGE_STATE });
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await context.close();
  });

  test("the restored session lands on the overview", async () => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText("Patients on file")).toBeVisible();
  });

  test("lists patients a page at a time, never the whole table", async () => {
    await page.goto("/patients");

    const rows = page.locator("tbody tr");
    await expect(rows.first()).toBeVisible({ timeout: 30_000 });

    // 14,497 patients live behind this screen; a page must never render them all.
    expect(await rows.count()).toBeLessThanOrEqual(25);

    // The range readout proves the server paginated rather than the client
    // slicing a full 14k payload.
    await expect(page.locator("p[aria-live='polite']")).toHaveText(
      /^Showing 1–\d+ of [\d,]+ patients$/,
    );
  });

  test("search runs on the server and keeps accented names intact", async () => {
    await page.goto("/patients");

    // 609 patients have names like this; a normalising search would lose them.
    const searchRequest = page.waitForRequest((request) =>
      request.url().includes("/api/patients?search=Lepa"),
    );
    await page.getByLabel("Search for a patient").fill("Lepaña");
    await searchRequest;

    await expect(page.getByText(/patients match what you typed/)).toBeVisible();
    await expect(page.getByRole("cell", { name: /Lepaña/ }).first()).toBeVisible();
  });

  test("opens a patient record with the ledger given top billing", async () => {
    await page.goto("/patients");

    await page.locator("tbody tr").first().locator("a").first().click();
    await expect(page).toHaveURL(/\/patients\/\d+$/);

    // The ledger is the workflow; the 99.3%-empty oral exam sits below it.
    const ledger = page.getByText("Treatments and payments", { exact: true });
    const exam = page.getByText("Mouth examinations", { exact: true });
    await expect(ledger).toBeVisible({ timeout: 30_000 });
    await expect(exam).toBeVisible();

    const ledgerBox = await ledger.boundingBox();
    const examBox = await exam.boundingBox();
    expect(ledgerBox!.y).toBeLessThan(examBox!.y);
  });

  test("no control in the app shell is an icon with no words", async () => {
    await page.goto("/patients");
    await expect(page.getByRole("link", { name: "Patients" })).toBeVisible();

    const unlabelled = await page.evaluate(() =>
      [...document.querySelectorAll("button, a")]
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .filter((el) => !(el.textContent ?? "").trim())
        // The dev-tools overlay is Next's own and is not shipped to the clinic.
        .filter((el) => !el.closest("nextjs-portal"))
        .map((el) => el.outerHTML.slice(0, 140)),
    );
    expect(unlabelled).toEqual([]);
  });

  test("the screen colours can be switched and the choice sticks", async () => {
    await page.goto("/patients");

    await page.getByRole("button", { name: "Dark", exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // The choice has to survive a reload, or staff re-pick it every morning.
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/dark/);

    // "Automatic" must stay reachable after a manual choice.
    await page.getByRole("button", { name: "Automatic" }).click();
    await page.getByRole("button", { name: "Light", exact: true }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  });

  test("losing the clinic computer raises a banner, and it clears itself", async () => {
    // Deliberately slow: it waits for the failure to surface and then for the
    // /health poll to notice the PC is back.
    test.setTimeout(90_000);

    await page.goto("/patients");
    // Wait for the page itself, not just the sidebar: the shell renders while
    // the session is still being restored, and cutting the API before that
    // finishes signs the user out instead of showing the banner.
    const search = page.getByLabel("Search for a patient");
    await expect(search).toBeVisible({ timeout: 30_000 });

    // Abort every API call at the transport layer — the same shape of failure
    // as the clinic PC going to sleep or the tablet dropping off the wifi.
    await page.route("**/api/**", (route) => route.abort("failed"));
    await search.fill("Cruz");

    await expect(
      page.getByText("Not connected to the clinic computer"),
    ).toBeVisible({ timeout: 15_000 });
    // It must say the work was not saved, not just that something failed.
    await expect(page.getByText(/will not be saved/)).toBeVisible();

    // Let the clinic PC answer again; the /health poll should clear the banner
    // on its own, with no reload and nothing for the user to do.
    await page.unroute("**/api/**");
    await expect(
      page.getByText("Not connected to the clinic computer"),
    ).toBeHidden({ timeout: 20_000 });
  });

  test("the keyboard shortcut finds a patient with an accented name", async () => {
    await page.goto("/patients");
    // The shortcut is registered by a client component, so wait for the page to
    // be interactive before pressing it.
    await expect(page.getByLabel("Search for a patient")).toBeVisible({
      timeout: 30_000,
    });
    await page.keyboard.press("Control+k");

    const input = page.getByPlaceholder("Type a patient's name…");
    await expect(input).toBeVisible({ timeout: 15_000 });
    await input.fill("Lepaña");

    const result = page.getByRole("option", { name: /Lepaña/ }).first();
    await expect(result).toBeVisible({ timeout: 15_000 });
    await result.click();
    await expect(page).toHaveURL(/\/patients\/\d+$/);
  });

  test("galleries request thumbnails, not full-size images", async () => {
    const fileRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/files/")) fileRequests.push(request.url());
    });

    await page.goto("/patients/12949");
    await expect(page.getByText("X-rays and scanned papers")).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(1500);

    // A panoramic x-ray is 3–8 MB. Six at full size over clinic wifi is unusable.
    for (const url of fileRequests) {
      expect(url).toContain("thumb=1");
    }
  });
});
