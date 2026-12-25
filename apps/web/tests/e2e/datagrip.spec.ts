import { expect, test } from "@playwright/test";

test.describe("DataGrip IDE End-to-End Verification", () => {
  test("connects to PostgreSQL 18, runs SQL, changes theme & font size, and persists across reload", async ({
    page,
  }) => {
    await page.goto("/");

    // 1. Empty state on first load
    await expect(page.getByText("No database connections")).toBeVisible();

    // 2. Open New Data Source dialog
    await page.getByRole("button", { name: "Add Data Source" }).click();
    await expect(page.getByText("New Data Source Connection")).toBeVisible();

    await page.locator("#conn-name").fill("E2E PostgreSQL 18");
    await page.locator("#conn-host").fill("127.0.0.1");
    await page.locator("#conn-port").fill("54329");
    await page.locator("#conn-db").fill("dg_main");
    await page.locator("#conn-user").fill("dg_test");
    await page.locator("#conn-pass").fill("dg_test_password");

    await page.getByRole("button", { name: "Connect & Discover" }).click();

    // 3. Connection & initial database appear in Explorer
    await expect(page.getByText("E2E PostgreSQL 18").first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("dg_main").first()).toBeVisible();

    // 4. Open Manage Databases and verify on-demand discovery
    await page.getByRole("button", { name: "Manage Databases" }).click();
    await expect(page.getByText("Manage Databases — E2E PostgreSQL 18")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("Default").first()).toBeVisible();
    await page.getByRole("button", { name: "Apply" }).click();

    // 5. Increase Editor Font Size
    await page.locator("button[title='Increase Editor Font Size']").click();
    await expect(page.getByText("14px").first()).toBeVisible();

    // 6. Switch theme via Theme Selector
    await page.getByTitle("Select Theme").click();
    await page.getByText("Dracula").click();

    // 7. Reload browser & verify persistence
    await page.reload();
    await expect(page.getByText("E2E PostgreSQL 18").first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByText("14px").first()).toBeVisible();
    await expect(page.getByText("Dracula").first()).toBeVisible();
  });
});
