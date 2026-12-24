# Known Gaps and Unimplemented Behavior

Everything below was verified in source at the time this directory was authored. Treat it as an accurate gap list, not a backlog you are authorized to fix without an explicit task. Do not document these as working features.

## Database Engines

- **No backend adapter for SQLite, SQL Server (MSSQL), or MongoDB.** `DatabaseEngine` and the connection dialog enum include them, but `getAdapterForConfig(config)` only handles `postgresql`, `mysql`, `mariadb`, and throws `Backend adapter for engine "<engine>" is not configured yet.` The dialog's connect path falls back to local `addConnection()`/`updateConnection()` metadata for these engines rather than a live server connection.
- **MongoDB, SQLite, MSSQL have no discovery, SQL execution, transaction, or grid-edit support.** Only local metadata shells exist.
- **MySQL/MariaDB adapter is narrower than PostgreSQL**:
  - No stored routine/sequence/type introspection (returns empty arrays).
  - `getTableDetails` returns columns only (no indexes/foreign keys/constraints).
  - Limited create/rename/drop parity compared with PG; check `mysql-adapter.ts` before claiming parity.
  - No maintenance-database drop guard equivalent on MySQL.
- **PostgreSQL `getTableDetails` returns an empty `foreignKeys` array** even though `getColumns`/FK metadata collection exists in parts of the adapter; Structure panel/FK display may be limited as a result. Verify actual behavior in `lib/database/adapters/postgres-adapter.ts` before fixing.
- **MariaDB timeout gap:** `execution-manager` applies `SET SESSION max_execution_time` only when `config.engine === "mysql"`, not for MariaDB. Do not claim query timeouts work identically on MariaDB; `tests/integration` covers MariaDB connect/discovery, not timeout.
- **MySQL multi-statements disabled** (no `multipleStatements`); running SQL scripts with multiple statements in one editor run may fail on MySQL/MariaDB while PostgreSQL may accept multi-statement queries depending on driver call. Do not promise script execution parity.

## Security / Host Policy

- `validateHostPolicy` is **string-based only**. It blocks `169.254.169.254`, `metadata.google.internal`, and `100.100.100.200` and restricts production hosts to allowlist unless `ALLOW_ANY_DB_HOST=true`. It does **not** resolve DNS, block private RFC1918 ranges, normalize alternate IP encodings, or check IPv6 private/ULA ranges. A hostname resolving to an internal IP is not blocked. Do not describe the SSRF protection as complete; `PHASE_8_SECURITY_REPORT.md` records this gap.
- There is no authentication or user account system; the cookie is an anonymous session identifier with `httpOnly`/`sameSite`/`secure` flags. Anyone who can reach the app can attempt connections subject to host policy. Do not expose on untrusted networks without auth.
- `connectionUrl` is persisted in localStorage as entered. Do not store secrets in it or claim URLs are stripped. Other connection fields persisted include host, port, database, username, name, SSL mode.
- `sanitizeDbError` redacts URL credentials and `password=` params; other driver error text could still contain schema details. Do not expand error disclosure without review.

## Features That Are Partial or Placeholder

- **Top navbar and context-menu placeholders:** many menu entries fall through to `toast.info(`${menu} → ${action}`)` or similar info toasts, and several context-menu items open generated DDL/SQL templates in a console rather than performing direct actions (e.g., some object creation shortcuts, folder move, introspection level, DDL mapping). Inspect `top-navbar.tsx` and `database-context-menu.tsx` before claiming a menu action is implemented.
- **Schema Tools diagrams:** `SchemaToolsDialog` `diagram` mode renders loaded table/column cards in a grid with PK markers; there are no relationship lines, auto-layout, or live graph. `compare` mode compares table names and column counts between two loaded schemas in the current database only.
- **Import CSV parser:** `import-data-dialog.tsx` splits CSV on commas (simple parser); quoted fields containing commas/newlines and full RFC 4180 escaping are not supported. JSON import expects a JSON array of row objects. Imports are capped at 500 operations via grid-edit.
- **SQL Terminal:** `right-tool-panel.tsx` terminal handles `help` and `clear` locally and delegates any other input to `runQuery`; it is not a persistent shell with custom commands.
- **Save (Ctrl+S):** only marks the tab clean and shows a toast; no file is written to disk.
- **Settings checkboxes without runtime consumers:** `compactMode`, `showTemplatesByDefault`, `autoIntrospection`, `confirmBeforeDrop`, `restoreSession`, `restoreEditorTabs` are persisted/displayed in Settings but were not found to be read by runtime behavior. Do not wire them or document them as working controls without verifying/searching first. `confirmBeforeDrop` notably does not disable confirmation dialogs.
- **EditorTab type `"ddl"`**: exists in `types/database.ts`, but only `console` and `table` tabs are opened by store actions. Do not assume a DDL tab type implementation.
- **Structure panel FK display:** relies on `getTableDetails` metadata; PostgreSQL returns empty FKs, MySQL returns columns only. The panel can still show columns/indexes/DDL where available.
- **TanStack Query is not the main data layer:** provider is mounted but `useQuery` appears only in `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`; everything else uses Zustand actions with direct `fetch`. Do not add `useQuery` expectations to unrelated flows without checking patterns.
- **`@testing-library/react` installed but unused** by current tests; tests are pure function/store tests in jsdom.
- **`hooks/` is empty** (`.gitkeep` only).
- **Root `README.md`** is generic Next.js/shadcn boilerplate and inaccurate for this app.

## Verification Gaps (as of authoring)

- `npm test` runs `tests/integration/db-integration.test.ts` too; without Docker services it fails with `ECONNREFUSED 127.0.0.1:54329` (observed: 9 failed/1 passed when services were down). Mark integration status as `BLOCKED`/`FAIL` appropriately; do not claim the full suite passes.
- `tests/e2e/datagrip.spec.ts` requires a built app, live PostgreSQL fixture, and the hardcoded `/home/farhan/.bun/bin/bun` server path; it was not run in the authoring session. Historical `PHASE_8_E2E_REPORT.md` records earlier results and should not be cited as current-session evidence.
- Historical `PHASE_8_*` reports record some `NOT RUN` items; read them for context but treat as historical evidence only.
- No CI workflow files were observed in the repo root; there is no automated pipeline to rely on.
- `npm run build` was not part of the documentation task validation unless explicitly run; do not claim a build passes without running it.
- Known lint warning (not error): React Compiler incompatible-library warning for `form.watch` in `components/connections/connection-dialog.tsx` (~line 194). Do not "fix" by refactoring form behavior unless the task includes it.

## Cleanup and Environment Notes

- `test-results/` contains a Playwright trace artifact on disk; do not modify or commit it.
- Docker binaries may be present while daemon/services are stopped (observed `docker ps` empty, `/usr/bin/docker` present). Starting services requires a running daemon and may be unavailable in the environment.
- Server-side connection/execution maps live only in `globalThis` process memory (restart/multi-worker limitations documented in [`database-layer.md`](./database-layer.md)).
