import { expect, test } from "@playwright/test";

test.describe("Cross-browser database workflow", () => {
  test("connects to PostgreSQL, executes SQL, and renders results", async ({ page }) => {
    const connectionName = `Cross Browser PG ${Date.now()}`;
    await page.goto("/");
    await expect(page.locator(".monaco-editor").first()).toBeVisible({
      timeout: 20_000,
    });

    await page.getByRole("button", { name: "Add Data Source" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("New Data Source Connection")).toBeVisible();

    await page.locator("#conn-name").fill(connectionName);
    await page.locator("#conn-host").fill("127.0.0.1");
    await page.locator("#conn-port").fill("54329");
    await page.locator("#conn-db").fill("dg_main");
    await page.locator("#conn-user").fill("dg_test");
    await page.locator("#conn-pass").fill("dg_test_password");
    await dialog.getByRole("button", { name: "Connect & Discover" }).click();

    await expect(
      page.getByRole("treeitem").filter({ hasText: connectionName }).first(),
    ).toBeVisible({ timeout: 10_000 });

    const editor = page.locator(".monaco-editor .view-lines").first();
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await editor.click();
    const isMac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
    await page.keyboard.press(isMac ? "Meta+A" : "Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("SELECT 1 AS cross_browser;");

    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/db/query") &&
        response.request().method() === "POST",
    );
    await page
      .getByTestId("sql-editor")
      .getByRole("button", { name: "Run", exact: true })
      .click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);

    const resultsGrid = page.getByRole("table", { name: "Query Results Grid" });
    await expect(
      resultsGrid.locator('tr[data-row-index="0"] td[data-column="cross_browser"]'),
    ).toContainText("1");
    await expect(page.getByRole("button", { name: "Next Page" })).toBeDisabled();
  });
});
