import { expect, test } from "@playwright/test";

const VIEWPORTS = [
  { label: "mobile", width: 390, height: 844 },
  { label: "tablet", width: 768, height: 1024 },
  { label: "desktop", width: 1440, height: 900 },
] as const;

test.describe("Responsive viewport coverage", () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.label} (${viewport.width}x${viewport.height}) keeps primary controls and dialogs usable`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto("/");

      await expect(page.getByTestId("sql-editor")).toBeVisible();
      const addSource = page.getByRole("button", { name: "Add Data Source" });
      await expect(addSource).toBeVisible();
      await expect(page.getByRole("button", { name: "Run Query" })).toBeVisible();

      const documentMetrics = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        htmlScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
      }));
      expect(documentMetrics.htmlScrollWidth).toBeLessThanOrEqual(
        documentMetrics.innerWidth + 1,
      );
      expect(documentMetrics.bodyScrollWidth).toBeLessThanOrEqual(
        documentMetrics.innerWidth + 1,
      );

      await addSource.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText("New Data Source Connection")).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(documentMetrics.innerWidth + 1);
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
    });
  }

  test("mobile viewport connects, runs SQL, and shows query results", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const connectionName = `Mobile PG ${Date.now()}`;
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
    await page.keyboard.type("SELECT 7 AS mobile_ok;");
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/db/query") &&
        response.request().method() === "POST",
    );
    await page
      .getByTestId("sql-editor")
      .getByRole("button", { name: "Run", exact: true })
      .click();
    expect((await responsePromise).status()).toBe(200);

    const grid = page.getByRole("table", { name: "Query Results Grid" });
    await expect(
      grid.locator('tr[data-row-index="0"] td[data-column="mobile_ok"]'),
    ).toContainText("7");
    const metrics = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
  });
});
