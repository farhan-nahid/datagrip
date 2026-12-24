# Phase 9 E2E Report

**Date:** 2026-12-24
**Runner:** Playwright (`bunx playwright test --reporter=line`)
**Browser:** Chromium headless via Playwright (fresh context per test)
**Server:** production build (`bun run build`) served by `/home/farhan/.bun/bin/bun run start -- -p 3000`
**Server env:** `ALLOWED_DB_HOSTS=127.0.0.1,localhost`, `DATAGRIP_DEPLOYMENT_MODE=single-instance`
**Base URL:** `http://127.0.0.1:3000`
**Fixtures:** PostgreSQL 18.7 (`127.0.0.1:54329`), MySQL 8.4.13 (`127.0.0.1:33069`), MariaDB 11.8.10 (`127.0.0.1:33079`)

## Verdict

**PASS — 20/20 tests passed, 0 failed, 0 skipped** in the final run. Files: `tests/e2e/datagrip.spec.ts` (1), `tests/e2e/database-api.spec.ts` (11), `tests/e2e/database-workflows.spec.ts` (8).

`playwright.config.ts` uses `timeout: 60_000`, `expect.timeout: 15_000`, `reuseExistingServer: false`, and injects the allowlist and single-instance env vars for the webServer.

## Existing Regression E2E — `tests/e2e/datagrip.spec.ts`

| ID | Test | Purpose | Expected | Actual | Status |
| --- | --- | --- | --- | --- | --- |
| E2E-LEGACY-01 | `connects to PostgreSQL 18, runs SQL, changes theme & font size, and persists across reload` | Preserve original end-to-end happy path. | Empty state shows `No database connections`; connect dialog reveals PostgreSQL 18; explorer shows connection and `dg_main`; Manage Databases applies; font size changes to 14px; theme switches to Dracula; reload keeps connection/theme/font preferences. | All assertions passed. | PASS |

Source: `tests/e2e/datagrip.spec.ts`, `components/connections/connection-dialog.tsx`, `components/layout/top-navbar.tsx`, `components/explorer/database-explorer.tsx`, `stores/*`.

## HTTP Grid-Edit and Security E2E — `tests/e2e/database-api.spec.ts` (11 tests)

All requests are issued through Playwright API request contexts with `Origin: http://127.0.0.1:3000` unless testing CSRF. Qualified identifiers are quoted per engine; MySQL/MariaDB DDL is split into single statements because `multipleStatements` is disabled.

| ID | Test | Purpose | Expected | Actual | Status |
| --- | --- | --- | --- | --- | --- |
| E2E-API-01 | `postgresql: composite PK insert/update/delete/select and value coercion` | Verify full grid-edit contract on PostgreSQL. | 2-row insert with NULL/JSON/date/timestamp/decimal/binary succeeds with `appliedCount:2`, `affectedRows:2`; select round-trips `meta` JSON, `amount` `12.345`, date `2026-12-24`, timestamp `2026-12-24 10:20:30.123`, binary `0x0102ff`, and NULLs; update via composite PK + expectedValues with ISO timestamp persists; NULL update works; delete with full expected row works; mixed insert/update/delete batch reports `appliedCount:3`, `affectedRows:3` and final row state matches. | All assertions passed. | PASS |
| E2E-API-02 | `mysql: composite PK insert/update/delete/select and value coercion` | Same contract on MySQL 8.4, including `CAST(? AS JSON)`. | Same expected states as PG across insert/select/update/null/delete/batch, with MySQL `JSON` coercion. | All assertions passed. | PASS |
| E2E-API-03 | `mariadb: composite PK insert/update/delete/select and value coercion` | Same contract on MariaDB 11 without MySQL-only JSON cast. | Same expected states across insert/select/update/null/delete/batch. | All assertions passed. | PASS |
| E2E-API-04 | `postgresql: rejects no-PK updates/deletes, invalid columns, and conflicting PKs` | Reject unsafe grids and roll back conflicting batch. | Insert into no-PK table succeeds; no-PK update/delete 400 `has no primary key`; invalid insert/update column 400 naming invalid column; non-PK/missing/NULL PK 400 explicit; missing table 404; duplicate-composite-PK batch >=400 and count remains 0. | All assertions passed. | PASS |
| E2E-API-05 | `mysql: rejects no-PK updates/deletes, invalid columns, and conflicting PKs` | Same rejection matrix on MySQL. | Same expected explicit errors/rollback. | All assertions passed. | PASS |
| E2E-API-06 | `mariadb: rejects no-PK updates/deletes, invalid columns, and conflicting PKs` | Same rejection matrix on MariaDB. | Same expected explicit errors/rollback. | All assertions passed. | PASS |
| E2E-API-07 | `postgresql: detects stale/concurrent modification and rolls back batches` | Optimistic concurrency and atomic batch rollback. | Concurrent update makes expected-value update return 409; value stays `changed elsewhere`; stale delete returns 409; batch `[valid insert, stale update]` returns 409 `Batch rolled back`; inserted row count 0; row 2 stays `second`. | All assertions passed. | PASS |
| E2E-API-08 | `mysql: detects stale/concurrent modification and rolls back batches` | Same stale/rollback behavior on MySQL. | Same 409 responses and rollback state. | All assertions passed. | PASS |
| E2E-API-09 | `mariadb: detects stale/concurrent modification and rolls back batches` | Same stale/rollback behavior on MariaDB. | Same 409 responses and rollback state. | All assertions passed. | PASS |
| E2E-API-10 | `rejects missing Origin and cross-origin mutations` | HTTP CSRF boundary. | Missing Origin → 400 `/Missing Origin/`; `Origin: http://evil.example` → 400 `/Cross-origin/`. | Both returned expected status/body. | PASS |
| E2E-API-11 | `blocks cross-session access to connections, queries, cancels, transactions and grid edits` | Cross-session ownership on all stateful routes. | Session B using Session A connection/table ids gets 403 `Unauthorized` (grid-edit/query/discover/transaction/cancel), while owner flows succeed. | All cross-session requests rejected 403/Unauthorized; owner controls passed. | PASS |

Source: `tests/e2e/database-api.spec.ts`, `app/api/db/grid-edit/route.ts`, `app/api/db/connections/route.ts`, `app/api/db/discover/route.ts`, `app/api/db/query/route.ts`, `app/api/db/query/cancel/route.ts`, `app/api/db/transaction/route.ts`, `lib/database/api-security.ts`.

## UI E2E — `tests/e2e/database-workflows.spec.ts` (8 tests, serial)

UI helpers paste multiline SQL through the clipboard (granted clipboard permissions) because Monaco auto-closes parentheses with `keyboard.insertText`. Context-menu locators use regex prefix matching because accessible names include shortcut text. Grid rows are located by PK cell value after apply because PostgreSQL heap order can change after re-query.

| ID | Test | Purpose | Expected | Actual | Status |
| --- | --- | --- | --- | --- | --- |
| E2E-UI-01 | `PostgreSQL execute (Ctrl+Enter), format, save, cancel, and SQL error handling` | Core editor execution, formatting, save toast, cancellation, and error surfacing. | Connect PG, expand database; Ctrl+Enter runs `SELECT 42 AS answer;` → grid shows 42; Format persists formatted SQL (`SELECT` + newline) in localStorage; Ctrl+S shows `Console saved`; `SELECT pg_sleep(20);` shows Executing, Stop is enabled, clicking Stop clears Executing, disables Stop, Output shows `Query cancelled by user.`; invalid table query returns HTTP 400 and Messages shows `does not exist`. | All assertions passed. | PASS |
| E2E-UI-02 | `PostgreSQL reload, password-free persistence, wrong-password error, and reconnect` | Safe persistence and reconnect flow. | localStorage `datagrip-connections` contains connection name and not password; reload shows connection; context Connect opens Authenticate dialog; wrong password shows authentication error; correct password closes dialog; `SELECT 7 AS reconnected;` shows 7. | All assertions passed. | PASS |
| E2E-UI-03 | `MySQL 8.4 connect via engine picker and execute a query` | MySQL UI connection path. | Engine picker selects MySQL; connection connects; explorer shows `dg_main`; Manage Databases cancel closes without changes; `SELECT 1 AS mysql_ok, VERSION() AS v;` shows 1 and version containing `8.4`. | All assertions passed. | PASS |
| E2E-UI-04 | `discovery visibility toggles databases without dropping them` | Manage Databases visibility toggles. | Default `postgres` hidden from explorer while `dg_main` visible; checking `postgres` and Apply shows postgres tree item and keeps `dg_main`; unchecking and Apply hides postgres while `dg_main` remains. | All assertions passed. | PASS |
| E2E-UI-05 | `manual transactions commit and roll back through toolbar controls` | Manual transaction ownership/UI flow. | Create table; switch Tx: Auto → Manual Commit; insert row 1; Commit enabled then click commit → disabled, toast `Transaction committed`; switch to Auto, query shows row 1; switch Manual, insert row 2, click Rollback → disabled, toast `Transaction rolled back`; switch Auto, query shows only committed row and not `rolled back`; cleanup drop. | All assertions passed. | PASS |
| E2E-UI-06 | `Data Grid edits, applies insert/update/delete, and shows failures` | Grid edit/apply end-to-end. | Create/seed table, expand tree/table to load PK metadata, open table results; dblclick edit `alpha`→`alpha-edited`, Apply returns HTTP 200 `appliedCount:1, affectedRows:1`, grid re-query shows edit; Add Row insert id 3/name gamma/amount 30.25 applies 200 and shows gamma; select beta row, mark deletion, Apply 200 and beta removed while alpha-edited/gamma remain; stale edit applied while same-session HTTP query modifies row → Apply returns 409 and visible stale/modified error; cleanup drop. | All assertions passed. | PASS |
| E2E-UI-07 | `create, rename, and drop database and table through explorer dialogs` | Explorer DDL lifecycle. | Datasource context New → Database dialog creates DB and it appears; Rename changes tree name and removes old; Drop Database requires typed confirmation and removes it; schema context New → Table (Designer) creates table via `#table-designer-name`; table rename updates tree; Object Actions → Drop table confirmation removes table. | All assertions passed. | PASS |
| E2E-UI-08 | `session isolation, panel resizing persistence` | Cross-session boundary and layout persistence. | Second browser context sees `No database connections`; foreign query with first connection id returns 403 `Unauthorized`; dragging explorer separator right increases `explorerWidthPct` > 20 and moves separator >30px; dragging horizontal separator changes `editorHeightPct` from 54; reload keeps connection and exact saved `explorerWidthPct`/`editorHeightPct`; no stale initial layout callback overwrites them. | All assertions passed. | PASS |

Source: `tests/e2e/database-workflows.spec.ts`, `components/layout/app-shell.tsx`, `components/results/data-grid.tsx`, `components/sql-editor/editor-toolbar.tsx`, `components/layout/top-navbar.tsx`, `components/connections/reconnect-password-dialog.tsx`, `components/explorer/database-explorer.tsx`, `components/database-explorer/dialogs/table-designer-dialog.tsx`.

## Test-Support UI Changes (for E2E reliability and accessibility)

- Added accessible labels: `Stop Execution`, `Commit Transaction`, `Rollback Transaction`, `Previous Page`, `Next Page`, `Add Row`, `Mark Selected Rows for Deletion`, `Copy Rows (TSV)`, results table `Query Results Grid`, and `#table-designer-name` label linkage.
- Added stable grid attributes: `data-row-index` on result rows and `data-column` on cells.
- Fixed panel layout persistence in `components/layout/app-shell.tsx` by passing computed `defaultLayout` to horizontal/vertical groups and only persisting `onLayoutChanged` updates when `meta.isUserInteraction` (using `meta.requestedLayout ?? layout`). This prevents initial-mount callbacks from overwriting restored `useWorkspaceStore` values.
- Playwright config updated to 60s test / 15s expect timeouts, `reuseExistingServer: false`, and explicit fixture env. Secure production session cookie works over `http://127.0.0.1:3000` in Playwright.

## Remaining E2E Gaps / Notes

- Only Chromium is configured; Firefox/WebKit and mobile viewports are not covered.
- UI E2E covers PostgreSQL and MySQL connection flows and PostgreSQL DDL/transactions/grid editing; MariaDB is covered at integration and HTTP-grid-edit levels, not through the connection-dialog UI.
- Panel resizing tests assert persisted percentage changes and reload equality, not pixel-perfect visual layout across viewport sizes.
- No visual regression/screenshot diffing or accessibility audit beyond the specific ARIA labels/roles used by tests.
- Tests run serially (`test.describe.configure({ mode: "serial" })` in API/UI specs) against seeded Docker fixtures; they are not parallel stress tests and may leave fixture state that other tests must not assume (tests use unique names and cleanup where implemented).
- No CI workflow exists; these tests require Docker fixtures and the machine-specific `/home/farhan/.bun/bin/bun` webServer path.
- Do not run lint concurrently with Playwright: Playwright clears `test-results/` which can race ESLint scanning.
