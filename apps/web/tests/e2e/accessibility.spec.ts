import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

async function analyze(page: Page) {
  return new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
}

function summarizeViolations(
  violations: Awaited<ReturnType<typeof analyze>>["violations"],
): string {
  return violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact ?? "unknown"}): ${violation.help} [${violation.nodes.length} node(s)]`,
    )
    .join("\n");
}

test.describe("Automated accessibility checks", () => {
  test("empty IDE shell has no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("No database connections")).toBeVisible();
    const results = await analyze(page);
    expect(results.violations, summarizeViolations(results.violations)).toEqual([]);
  });

  test("connection dialog has no WCAG A/AA violations", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Add Data Source" }).click();
    await expect(page.getByText("New Data Source Connection")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCSS("opacity", "1");
    const results = await analyze(page);
    expect(results.violations, summarizeViolations(results.violations)).toEqual([]);
  });

  test("connected workspace and results grid have no WCAG A/AA violations", async ({
    page,
  }) => {
    const connectionName = `A11y PG ${Date.now()}`;
    await page.goto("/");
    await expect(page.locator(".monaco-editor").first()).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Add Data Source" }).click();
    await page.locator("#conn-name").fill(connectionName);
    await page.locator("#conn-host").fill("127.0.0.1");
    await page.locator("#conn-port").fill("54329");
    await page.locator("#conn-db").fill("dg_main");
    await page.locator("#conn-user").fill("dg_test");
    await page.locator("#conn-pass").fill("dg_test_password");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Connect & Discover" })
      .click();
    await expect(
      page.getByRole("treeitem").filter({ hasText: connectionName }).first(),
    ).toBeVisible({ timeout: 10_000 });

    const editor = page.locator(".monaco-editor .view-lines").first();
    await expect(editor).toBeVisible({ timeout: 20_000 });
    await editor.click();
    const isMac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.userAgent));
    await page.keyboard.press(isMac ? "Meta+A" : "Control+A");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("SELECT 1 AS a11y_ok;");
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/db/query") &&
        response.request().method() === "POST",
    );
    await page
      .getByTestId("sql-editor")
      .getByRole("button", { name: "Run", exact: true })
      .click();
    await responsePromise;
    await expect(page.getByRole("table", { name: "Query Results Grid" })).toBeVisible();

    const results = await analyze(page);
    expect(results.violations, summarizeViolations(results.violations)).toEqual([]);
  });
});
