import { expect, type Page, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const BASE_URL =
  process.env.E2E_BASE_URL || `http://127.0.0.1:${process.env.E2E_WEB_PORT || "3000"}`;
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:4000";

interface UiConnection {
  engine: "postgresql" | "mysql" | "mariadb";
  engineLabel?: string;
  port: number;
  database: string;
  username: string;
  password: string;
}

const PG: UiConnection = {
  engine: "postgresql",
  port: 54329,
  database: "dg_main",
  username: "dg_test",
  password: "dg_test_password",
};

const MYSQL: UiConnection = {
  engine: "mysql",
  engineLabel: "MySQL",
  port: 33069,
  database: "dg_main",
  username: "root",
  password: "dg_root_password",
};

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function treeRow(page: Page, text: string | RegExp) {
  return page.getByRole("treeitem").filter({ hasText: text });
}

async function connectViaUi(page: Page, cfg: UiConnection, name: string): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Add Data Source" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("New Data Source Connection")).toBeVisible();

  if (cfg.engine !== "postgresql") {
    await dialog.getByRole("combobox").first().click();
    await page
      .getByRole("option", { name: cfg.engineLabel ?? cfg.engine, exact: true })
      .click();
  }

  await page.locator("#conn-name").fill(name);
  await page.locator("#conn-host").fill("127.0.0.1");
  await page.locator("#conn-port").fill(String(cfg.port));
  await page.locator("#conn-db").fill(cfg.database);
  await page.locator("#conn-user").fill(cfg.username);
  await page.locator("#conn-pass").fill(cfg.password);

  await dialog.getByRole("button", { name: "Connect & Discover" }).click();
  await expect(treeRow(page, name).first()).toBeVisible({ timeout: 10_000 });
}

async function expandNode(page: Page, text: string | RegExp): Promise<void> {
  const row = treeRow(page, text).first();
  await expect(row).toBeVisible();
  await row.locator("button").first().click();
}

async function setEditorSql(page: Page, sql: string): Promise<void> {
  const view = page.locator(".monaco-editor .view-lines").first();
  await expect(view).toBeVisible({ timeout: 20_000 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate((text) => navigator.clipboard.writeText(text), sql);
  await view.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Control+V");
  await page.waitForTimeout(100);
}

function editorRunButton(page: Page) {
  return page.getByTestId("sql-editor").getByRole("button", { name: "Run", exact: true });
}

async function runSqlViaRunButton(page: Page, sql: string) {
  await setEditorSql(page, sql);
  const responsePromise = page.waitForResponse(
    (r) => r.url().endsWith("/api/db/query") && r.request().method() === "POST",
  );
  await editorRunButton(page).click();
  const res = await responsePromise;
  await res.finished();
  return res;
}

function resultsGrid(page: Page) {
  return page.getByRole("table", { name: "Query Results Grid" });
}

function gridCell(page: Page, rowIndex: number, column: string) {
  return resultsGrid(page).locator(
    `tr[data-row-index="${rowIndex}"] td[data-column="${column}"]`,
  );
}

async function rowIndexForCellValue(
  page: Page,
  column: string,
  value: string,
): Promise<number> {
  const row = resultsGrid(page)
    .locator("tr[data-row-index]")
    .filter({
      has: page.locator(`td[data-column="${column}"]`, {
        hasText: new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
      }),
    })
    .first();
  await expect(row).toBeVisible();
  const index = await row.getAttribute("data-row-index");
  if (index === null) throw new Error("row index not found");
  return Number(index);
}

async function editGridCell(
  page: Page,
  rowIndex: number,
  column: string,
  value: string,
): Promise<void> {
  const cell = gridCell(page, rowIndex, column);
  await cell.dblclick();
  const input = cell.locator("input");
  await expect(input).toBeVisible();
  await input.fill(value);
  await input.press("Enter");
}

async function pickContextMenuSubItem(
  page: Page,
  trigger: string,
  item: string,
): Promise<void> {
  const triggerItem = page.getByRole("menuitem", { name: trigger, exact: true });
  await expect(triggerItem).toBeVisible();
  const subItem = page.getByRole("menuitem", { name: item, exact: true });
  await triggerItem.hover();
  try {
    await expect(subItem).toBeVisible({ timeout: 2_000 });
  } catch {
    // Base UI can leave a previously hovered submenu open after a right-click
    // lands on an item; clicking the trigger deterministically opens it.
    await triggerItem.click();
    await expect(subItem).toBeVisible();
  }
  await subItem.click();
}

test.describe("Database UI End-to-End", () => {
  test("E2E-UI-01 PostgreSQL execute (Ctrl+Enter), format, save, cancel, and SQL error handling", async ({
    page,
  }) => {
    const name = `E2E PG Control ${Date.now()}`;
    await connectViaUi(page, PG, name);
    await expandNode(page, name);
    await expect(treeRow(page, "dg_main").first()).toBeVisible();

    // Execute with Ctrl+Enter from Monaco.
    await setEditorSql(page, "SELECT 42 AS answer;");
    const responsePromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/query") && r.request().method() === "POST",
    );
    await page.locator(".monaco-editor .view-lines").first().click();
    await page.keyboard.press("Control+Enter");
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    await expect(gridCell(page, 0, "answer")).toContainText("42");

    // Format command updates the persisted editor tab.
    await setEditorSql(page, "select 1 as a, 2 as b from (select 1) as t where 1=1;");
    await page.getByRole("button", { name: "Format", exact: true }).click();
    await expect(page.getByText("SQL formatted").first()).toBeVisible();
    const formatted = await page.evaluate(() => {
      const raw = localStorage.getItem("datagrip-editor");
      if (!raw) return "";
      const parsed = JSON.parse(raw) as {
        state: { tabs: Array<{ id: string; content: string }>; activeTabId: string };
      };
      return (
        parsed.state.tabs.find((t) => t.id === parsed.state.activeTabId)?.content ?? ""
      );
    });
    expect(formatted).toContain("SELECT");
    expect(formatted).toContain("\n");

    // Save console via Monaco shortcut.
    await page.locator(".monaco-editor .view-lines").first().click();
    await page.keyboard.press("Control+S");
    await expect(page.getByText("Console saved").first()).toBeVisible();

    // Cancel a long-running query.
    await setEditorSql(page, "SELECT pg_sleep(20);");
    await editorRunButton(page).click();
    await expect(page.locator(".monaco-editor .view-lines").first()).toBeVisible();
    await expect(page.getByText("Executing query...").first()).toBeVisible();
    await page.waitForTimeout(350);
    const stop = page.locator("header").getByLabel("Stop Execution");
    await expect(stop).toBeEnabled();
    await stop.click();
    await expect(page.getByText("Executing query...")).toHaveCount(0);
    await expect(stop).toBeDisabled();
    await page.getByRole("button", { name: /^Output/ }).click();
    await expect(page.getByText("Query cancelled by user.").first()).toBeVisible();

    // Invalid SQL is surfaced without crashing the UI.
    const bad = await runSqlViaRunButton(
      page,
      "SELECT * FROM p9_definitely_missing_table_xyz;",
    );
    expect(bad.status()).toBe(400);
    await page.getByRole("button", { name: /^Messages/ }).click();
    await expect(page.getByText(/does not exist/i).first()).toBeVisible();
  });

  test("E2E-UI-02 PostgreSQL reload, password-free persistence, wrong-password error, and reconnect", async ({
    page,
  }) => {
    const name = `E2E PG Reconnect ${Date.now()}`;
    await connectViaUi(page, PG, name);

    const stored = await page.evaluate(
      () => localStorage.getItem("datagrip-connections") ?? "",
    );
    expect(stored).not.toContain(PG.password);
    expect(stored).toContain(name);

    await page.reload();
    const row = treeRow(page, name).first();
    await expect(row).toBeVisible();

    await row.click({ button: "right" });
    await page.getByRole("menuitem", { name: /^Connect\b/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Authenticate — ${name}`)).toBeVisible();

    await dialog.locator("#reconnect-password").fill("definitely-wrong-password");
    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(
      dialog
        .getByText(/password authentication failed|authentication failed|Access denied/i)
        .first(),
    ).toBeVisible({ timeout: 10_000 });

    await dialog.locator("#reconnect-password").fill(PG.password);
    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 10_000 });

    await runSqlViaRunButton(page, "SELECT 7 AS reconnected;");
    await expect(gridCell(page, 0, "reconnected")).toContainText("7");
  });

  test("E2E-UI-03 MySQL 8.4 connect via engine picker and execute a query", async ({
    page,
  }) => {
    const name = `E2E MySQL ${Date.now()}`;
    await connectViaUi(page, MYSQL, name);
    await expandNode(page, name);
    await expect(treeRow(page, "dg_main").first()).toBeVisible();

    await page.getByRole("button", { name: "Manage Databases" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Manage Databases — ${name}`)).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toBeHidden();

    await runSqlViaRunButton(page, "SELECT 1 AS mysql_ok, VERSION() AS v;");
    await expect(gridCell(page, 0, "mysql_ok")).toContainText("1");
    await expect(gridCell(page, 0, "v")).toContainText("8.4");
  });

  test("E2E-UI-04 discovery visibility toggles databases without dropping them", async ({
    page,
  }) => {
    const name = `E2E PG Visibility ${Date.now()}`;
    await connectViaUi(page, PG, name);
    await expandNode(page, name);
    await expect(treeRow(page, "dg_main").first()).toBeVisible();

    await page.getByRole("button", { name: "Manage Databases" }).click();
    let dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Manage Databases — ${name}`)).toBeVisible();
    await expect(dialog.getByText("Default").first()).toBeVisible();

    const postgresRow = dialog
      .locator("div")
      .filter({ has: page.getByText("postgres", { exact: true }) })
      .filter({ has: page.getByRole("checkbox") })
      .last();
    await expect(postgresRow).toBeVisible();
    await postgresRow.getByRole("checkbox").click();
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(dialog).toBeHidden();

    const postgresTreeNode = page
      .getByRole("treeitem")
      .filter({ has: page.getByText("postgres", { exact: true }) });
    await expect(postgresTreeNode.first()).toBeVisible();
    await expect(treeRow(page, "dg_main").first()).toBeVisible();

    await page.getByRole("button", { name: "Manage Databases" }).click();
    dialog = page.getByRole("dialog");
    const postgresRowAgain = dialog
      .locator("div")
      .filter({ has: page.getByText("postgres", { exact: true }) })
      .filter({ has: page.getByRole("checkbox") })
      .last();
    await postgresRowAgain.getByRole("checkbox").click();
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(dialog).toBeHidden();

    await expect(postgresTreeNode).toHaveCount(0);
    await expect(treeRow(page, "dg_main").first()).toBeVisible();
  });

  test("E2E-UI-05 manual transactions commit and roll back through toolbar controls", async ({
    page,
  }) => {
    const name = `E2E PG Tx ${Date.now()}`;
    const table = uid("p9_e2e_tx");
    await connectViaUi(page, PG, name);

    const create = await runSqlViaRunButton(
      page,
      `CREATE TABLE ${table} (id int PRIMARY KEY, note text NOT NULL);`,
    );
    expect(create.status()).toBe(200);

    const header = page.locator("header");
    await header.getByText("Tx: Auto").click();
    await page.getByRole("menuitem", { name: "Manual Commit", exact: true }).click();
    await expect(header.getByText("Tx: Manual")).toBeVisible();

    // Commit path: manual mode begins a transaction, commit persists the row.
    const inserted = await runSqlViaRunButton(
      page,
      `INSERT INTO ${table} (id, note) VALUES (1, 'committed');`,
    );
    expect(inserted.status()).toBe(200);
    await expect(header.getByLabel("Commit Transaction")).toBeEnabled();
    await header.getByLabel("Commit Transaction").click();
    await expect(header.getByLabel("Commit Transaction")).toBeDisabled();
    await expect(page.getByText("Transaction committed").first()).toBeVisible();

    await header.getByText("Tx: Manual").click();
    await page.getByRole("menuitem", { name: "Auto Commit", exact: true }).click();
    await expect(header.getByText("Tx: Auto")).toBeVisible();

    await runSqlViaRunButton(page, `SELECT id, note FROM ${table} ORDER BY id;`);
    await expect(gridCell(page, 0, "id")).toContainText("1");
    await expect(gridCell(page, 0, "note")).toContainText("committed");

    // Rollback path: second insert is discarded.
    await header.getByText("Tx: Auto").click();
    await page.getByRole("menuitem", { name: "Manual Commit", exact: true }).click();
    const inserted2 = await runSqlViaRunButton(
      page,
      `INSERT INTO ${table} (id, note) VALUES (2, 'rolled back');`,
    );
    expect(inserted2.status()).toBe(200);
    await expect(header.getByLabel("Rollback Transaction")).toBeEnabled();
    await header.getByLabel("Rollback Transaction").click();
    await expect(header.getByLabel("Rollback Transaction")).toBeDisabled();
    await expect(page.getByText("Transaction rolled back").first()).toBeVisible();

    await header.getByText("Tx: Manual").click();
    await page.getByRole("menuitem", { name: "Auto Commit", exact: true }).click();
    await runSqlViaRunButton(page, `SELECT id, note FROM ${table} ORDER BY id;`);
    await expect(resultsGrid(page).locator("tbody tr")).toHaveCount(1);
    await expect(gridCell(page, 0, "note")).toContainText("committed");
    await expect(resultsGrid(page)).not.toContainText("rolled back");

    await runSqlViaRunButton(page, `DROP TABLE ${table};`);
  });

  test("E2E-UI-06 Data Grid edits, applies insert/update/delete, and shows failures", async ({
    page,
  }) => {
    const name = `E2E PG Grid ${Date.now()}`;
    const table = uid("p9_e2e_grid");
    await connectViaUi(page, PG, name);
    const create = await runSqlViaRunButton(
      page,
      `CREATE TABLE ${table} (
        id int PRIMARY KEY,
        name text,
        amount numeric(10,2)
      );`,
    );
    expect(create.status(), await create.text()).toBe(200);
    const seeded = await runSqlViaRunButton(
      page,
      `INSERT INTO ${table} (id, name, amount) VALUES
        (1, 'alpha', 10.50),
        (2, 'beta', 20.00);`,
    );
    expect(seeded.status()).toBe(200);

    await expandNode(page, name);
    await expandNode(page, "dg_main");
    await expect(treeRow(page, /^public/).first()).toBeVisible();
    await expandNode(page, /^public/);
    await expect(treeRow(page, table).first()).toBeVisible();
    // Load column metadata (including primary keys) before opening the grid.
    await expandNode(page, table);
    await expect(treeRow(page, "id").first()).toBeVisible();

    const tableRow = treeRow(page, table).first();
    await tableRow.dblclick();
    await expect(resultsGrid(page)).toBeVisible();
    let alphaRow = await rowIndexForCellValue(page, "id", "1");
    const betaRowIndex = await rowIndexForCellValue(page, "id", "2");
    await expect(gridCell(page, alphaRow, "name")).toContainText("alpha");
    await expect(gridCell(page, betaRowIndex, "name")).toContainText("beta");

    // Update a cell and apply.
    await editGridCell(page, alphaRow, "name", "alpha-edited");
    await expect(gridCell(page, alphaRow, "name")).toContainText("alpha-edited");
    await expect(page.getByRole("button", { name: /Review \(1\)/ })).toBeVisible();
    const updateApplyPromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/grid-edit") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const updateApply = await updateApplyPromise;
    expect(updateApply.status()).toBe(200);
    const updateBody = await updateApply.json();
    expect(updateBody).toMatchObject({ ok: true, appliedCount: 1, affectedRows: 1 });
    alphaRow = await rowIndexForCellValue(page, "id", "1");
    await expect(gridCell(page, alphaRow, "name")).toContainText("alpha-edited");

    // Insert a row via Add Row and apply.
    await page.getByLabel("Add Row").click();
    await editGridCell(page, 0, "id", "3");
    await editGridCell(page, 0, "name", "gamma");
    await editGridCell(page, 0, "amount", "30.25");
    const insertApplyPromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/grid-edit") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const insertApply = await insertApplyPromise;
    expect(insertApply.status()).toBe(200);
    expect(await insertApply.json()).toMatchObject({
      ok: true,
      appliedCount: 1,
      affectedRows: 1,
    });
    await expect(resultsGrid(page)).toContainText("gamma");

    // Delete the beta row and apply.
    const betaRow = resultsGrid(page)
      .locator("tbody tr")
      .filter({ hasText: "beta" })
      .first();
    await betaRow.getByRole("checkbox").click();
    await page.getByLabel("Mark Selected Rows for Deletion").click();
    const deleteApplyPromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/grid-edit") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const deleteApply = await deleteApplyPromise;
    expect(deleteApply.status()).toBe(200);
    expect(await deleteApply.json()).toMatchObject({
      ok: true,
      appliedCount: 1,
      affectedRows: 1,
    });
    await expect(resultsGrid(page)).not.toContainText("beta");
    await expect(resultsGrid(page)).toContainText("alpha-edited");
    await expect(resultsGrid(page)).toContainText("gamma");

    // Force a stale edit: edit in the grid, then modify the same row on the
    // server through the same session without reloading the grid result.
    const connId = await page.evaluate(() => {
      const raw = localStorage.getItem("datagrip-connections");
      if (!raw) return "";
      const parsed = JSON.parse(raw) as {
        state: { connections: Array<{ id: string }> };
      };
      return parsed.state.connections[0]?.id ?? "";
    });
    expect(connId).toMatch(/^conn-/);
    const id1Row = await rowIndexForCellValue(page, "id", "1");
    await editGridCell(page, id1Row, "name", "local-stale");
    await expect(gridCell(page, id1Row, "name")).toContainText("local-stale");
    const remote = await page.request.post(`${API_URL}/api/db/query`, {
      headers: { Origin: BASE_URL, "Content-Type": "application/json" },
      data: {
        connectionId: connId,
        database: PG.database,
        schema: "public",
        sql: `UPDATE ${table} SET name = 'remote-change' WHERE id = 1;`,
      },
    });
    expect(remote.status()).toBe(200);
    const staleApplyPromise = page.waitForResponse(
      (r) => r.url().endsWith("/api/db/grid-edit") && r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const staleApply = await staleApplyPromise;
    expect(staleApply.status()).toBe(409);
    await expect(page.getByText(/stale|modified\/deleted/i).first()).toBeVisible();

    await runSqlViaRunButton(page, `DROP TABLE ${table};`);
  });

  test("E2E-UI-07 create, rename, and drop database and table through explorer dialogs", async ({
    page,
  }) => {
    const name = `E2E PG DDL ${Date.now()}`;
    const dbName = `p9_e2e_db_${Date.now()}`;
    const dbName2 = `${dbName}_renamed`;
    const tableName = `p9_e2e_tbl_${Date.now()}`;
    const tableName2 = `${tableName}_renamed`;
    await connectViaUi(page, PG, name);
    await expandNode(page, name);

    // Create database through datasource context menu.
    await treeRow(page, name).first().click({ button: "right" });
    await pickContextMenuSubItem(page, "New", "Database...");
    let dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Create database", { exact: true })).toBeVisible();
    await dialog.locator("#create-obj-name").fill(dbName);
    await dialog.getByRole("button", { name: "Create", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(treeRow(page, dbName).first()).toBeVisible();

    // Rename database.
    await treeRow(page, dbName).first().click({ button: "right" });
    await page.getByRole("menuitem", { name: /^Rename\.\.\./ }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator("#rename-obj-name").fill(dbName2);
    await dialog.getByRole("button", { name: "Rename", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(treeRow(page, dbName2).first()).toBeVisible();
    await expect(treeRow(page, new RegExp(`^${dbName}$`))).toHaveCount(0);

    // Drop database via typed confirmation.
    await treeRow(page, dbName2).first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Drop Database...", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator("#confirm-drop-db").fill(dbName2);
    await dialog.getByRole("button", { name: "Drop Database", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(treeRow(page, dbName2)).toHaveCount(0);

    // Create table through schema context menu + Table Designer.
    await expandNode(page, "dg_main");
    await expect(treeRow(page, /^public/).first()).toBeVisible();
    await expandNode(page, /^public/);
    await treeRow(page, /^public/)
      .first()
      .click({ button: "right" });
    await pickContextMenuSubItem(page, "New", "Table (Designer)...");
    dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Table Designer — public")).toBeVisible();
    await dialog.locator("#table-designer-name").fill(tableName);
    await dialog.getByRole("button", { name: "Execute DDL", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(treeRow(page, tableName).first()).toBeVisible();

    // Rename table.
    await treeRow(page, tableName).first().click({ button: "right" });
    await page.getByRole("menuitem", { name: /^Rename\.\.\./ }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator("#rename-obj-name").fill(tableName2);
    await dialog.getByRole("button", { name: "Rename", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(treeRow(page, tableName2).first()).toBeVisible();
    await expect(treeRow(page, new RegExp(`^${tableName}$`))).toHaveCount(0);

    // Drop table via Object Actions confirmation.
    await treeRow(page, tableName2).first().click({ button: "right" });
    await pickContextMenuSubItem(page, "Object Actions", "Drop table...");
    const alert = page.getByRole("alertdialog");
    await expect(alert.getByText(`Drop table "public.${tableName2}"?`)).toBeVisible();
    await alert.getByRole("button", { name: "Drop table", exact: true }).click();
    await expect(alert).toBeHidden();
    await expect(treeRow(page, tableName2)).toHaveCount(0);
  });

  test("E2E-UI-08 session isolation, panel resizing persistence", async ({
    page,
    browser,
  }) => {
    const name = `E2E PG Isolation ${Date.now()}`;
    await connectViaUi(page, PG, name);

    let connId = "";
    await expect
      .poll(async () => {
        connId = await page.evaluate(() => {
          const raw = localStorage.getItem("datagrip-connections");
          if (!raw) return "";
          const parsed = JSON.parse(raw) as {
            state: { connections: Array<{ id: string; name: string }> };
          };
          return parsed.state.connections[0]?.id ?? "";
        });
        return connId;
      })
      .toMatch(/^conn-/);

    // A different browser context has its own session cookie and storage.
    const contextB = await browser.newContext();
    try {
      const pageB = await contextB.newPage();
      await pageB.goto("/");
      await expect(pageB.getByText("No database connections")).toBeVisible();
      await contextB.request.post(`${API_URL}/api/auth/session`, {
        headers: { Origin: BASE_URL },
      });
      const foreign = await contextB.request.post(`${API_URL}/api/db/query`, {
        headers: { Origin: BASE_URL, "Content-Type": "application/json" },
        data: {
          connectionId: connId,
          database: PG.database,
          schema: "public",
          sql: "SELECT 1;",
        },
      });
      expect(foreign.status()).toBe(403);
      expect((await foreign.json()).error).toMatch(/Unauthorized/i);
    } finally {
      await contextB.close();
    }

    // Resize explorer and editor/result split; values persist in workspace store.
    const separators = page.getByRole("separator");
    await expect(separators.first()).toBeVisible();
    const firstBox = await separators.first().boundingBox();
    expect(firstBox).not.toBeNull();
    await page.mouse.move(firstBox!.x + firstBox!.width / 2, firstBox!.y + 20);
    await page.mouse.down();
    await page.mouse.move(firstBox!.x + firstBox!.width / 2 + 120, firstBox!.y + 20, {
      steps: 6,
    });
    await page.mouse.up();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = localStorage.getItem("datagrip-workspace");
          if (!raw) return 0;
          const parsed = JSON.parse(raw) as { state: { explorerWidthPct: number } };
          return parsed.state.explorerWidthPct;
        });
      })
      .toBeGreaterThan(20);
    const movedFirst = await separators.first().boundingBox();
    expect(movedFirst!.x).toBeGreaterThan(firstBox!.x + 30);

    const secondBox = await separators.nth(1).boundingBox();
    expect(secondBox).not.toBeNull();
    await page.mouse.move(secondBox!.x + 40, secondBox!.y + secondBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(secondBox!.x + 40, secondBox!.y + secondBox!.height / 2 + 70, {
      steps: 6,
    });
    await page.mouse.up();

    await expect
      .poll(async () => {
        return page.evaluate(() => {
          const raw = localStorage.getItem("datagrip-workspace");
          if (!raw) return 54;
          const parsed = JSON.parse(raw) as { state: { editorHeightPct: number } };
          return parsed.state.editorHeightPct;
        });
      })
      .not.toBe(54);

    const savedLayout = await page.evaluate(() => {
      const raw = localStorage.getItem("datagrip-workspace");
      if (!raw) throw new Error("missing workspace state");
      const parsed = JSON.parse(raw) as {
        state: { explorerWidthPct: number; editorHeightPct: number };
      };
      return parsed.state;
    });

    await page.reload();
    await expect(treeRow(page, name).first()).toBeVisible();
    const reloaded = await page.evaluate(() => {
      const raw = localStorage.getItem("datagrip-workspace");
      if (!raw) throw new Error("missing workspace state");
      const parsed = JSON.parse(raw) as {
        state: { explorerWidthPct: number; editorHeightPct: number };
      };
      return parsed.state;
    });
    expect(reloaded.explorerWidthPct).toBe(savedLayout.explorerWidthPct);
    expect(reloaded.editorHeightPct).toBe(savedLayout.editorHeightPct);
  });
  test("E2E-UI-09 server-side pagination loads pages from the query API", async ({
    page,
  }) => {
    const name = `E2E PG Pagination ${Date.now()}`;
    await connectViaUi(page, PG, name);
    await expandNode(page, name);
    await expect(treeRow(page, "dg_main").first()).toBeVisible();

    const firstResponse = await runSqlViaRunButton(
      page,
      "SELECT g AS n FROM generate_series(1, 120) AS g ORDER BY g;",
    );
    expect(firstResponse.status()).toBe(200);
    const firstBody = await firstResponse.json();
    expect(firstBody.result).toMatchObject({
      rowCount: 50,
      limit: 50,
      offset: 0,
      hasMore: true,
      paginated: true,
    });
    await expect(gridCell(page, 0, "n")).toContainText("1");
    await expect(page.getByText("Rows 1-50 (page 1)")).toBeVisible();

    const nextResponsePromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/db/query") &&
        r.request().method() === "POST" &&
        r.request().postData()?.includes('"offset":50') === true,
    );
    await page.getByRole("button", { name: "Next Page" }).click();
    const nextResponse = await nextResponsePromise;
    expect(nextResponse.status()).toBe(200);
    const nextBody = await nextResponse.json();
    expect(nextBody.result).toMatchObject({
      limit: 50,
      offset: 50,
      hasMore: true,
      paginated: true,
    });
    await expect(gridCell(page, 0, "n")).toContainText("51");
    await expect(page.getByText("Rows 51-100 (page 2)")).toBeVisible();

    const lastResponsePromise = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/db/query") &&
        r.request().method() === "POST" &&
        r.request().postData()?.includes('"offset":100') === true,
    );
    await page.getByRole("button", { name: "Next Page" }).click();
    const lastResponse = await lastResponsePromise;
    expect(lastResponse.status()).toBe(200);
    const lastBody = await lastResponse.json();
    expect(lastBody.result).toMatchObject({
      rowCount: 20,
      offset: 100,
      hasMore: false,
      paginated: true,
    });
    await expect(gridCell(page, 0, "n")).toContainText("101");
    await expect(page.getByText("Rows 101-120 (page 3)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next Page" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Previous Page" })).toBeEnabled();
  });
});
