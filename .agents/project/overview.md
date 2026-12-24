# Project Overview

## What This Repository Is

`farhan-nahid/datagrip` is a browser-based database IDE inspired by JetBrains DataGrip, built as a single-page Next.js App Router application. The UI is a dense, dark-first IDE shell (menu/nav bars, resizable explorer/editor/results/tool panels, status bar, command palette, dialogs) backed by Next.js route handlers that open real database connections with `pg` and `mysql2`.

The root `README.md` is still the generic Next.js/shadcn template and is not an accurate product guide. Use this directory and the source files as the source of truth.

## Implemented Capabilities

### Connections and session lifecycle

- Connection dialog (`components/connections/connection-dialog.tsx`) supports PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, and MongoDB choices; fields include host, port, initial/maintenance database, username, password, SSL mode (`disable`, `require`, `verify-ca`, `verify-full`), optional connection URL, color tag, and Test Connection.
- Live connection behavior is implemented only for PostgreSQL (`PostgresAdapter`) and MySQL/MariaDB (`MysqlAdapter`) in `lib/database/connection-manager.ts`. Other engines fall through to local-only `addConnection()`/`updateConnection()` metadata.
- Connections are registered server-side only after a successful connect; passwords are kept in server memory per session and stripped from localStorage. After reload, persisted live connections become `disconnected` with `requiresPassword: true` and prompt for the password through `ReconnectPasswordDialog`.
- Server-side session identifier is cookie `datagrip_session` (`httpOnly`, `sameSite: strict`, secure in production). Connection configs, pools, active query tracking, and transactions are keyed by this session.

### Database Explorer and discovery

- Lazy, on-demand loading: expanding a database calls `loadSchemas`; expanding a schema calls `loadSchemaObjects`; expanding a table calls `loadTableColumns`. Discovery is implemented through `/api/db/discover`.
- Metadata includes tables, views, functions, procedures, sequences, types, extensions (type exists; populated only if adapter returns them), columns, indexes, constraints, and object properties/DDL.
- `ManageDatabasesDialog` discovers server databases and lets the user choose which databases appear in the tree. Hiding/reapplying selection changes local visibility only; it does not drop databases.
- Tree supports filter, collapse all, refresh/synchronize, double-click tables to open data, view properties, rename, create, copy names/DDL, set color, introspection level, hide database, diagnostics, and object actions through `DatabaseContextMenu`.

### SQL editor and execution

- Monaco SQL editor is dynamically imported with `ssr: false` (`components/sql-editor/editor.tsx`), client-only, with SQL keyword + catalog table/column completion, multi-tab consoles/table tabs, per-tab dirty state, cursor position, and formatting via `sql-formatter`.
- Query execution goes through `POST /api/db/query` and `executeManagedQuery` with active-query tracking, PostgreSQL `pg_cancel_backend` / MySQL `KILL QUERY` cancellation, and optional pinned-client transactions.
- Explain and Explain Analyze modes are available from the editor toolbar. Explain Analyze is gated by a confirmation dialog warning that the statement executes.
- Results panel tabs: Results, Output, Services, Query Plan, Messages.
- Manual transaction mode supports Begin on first query, Commit, and Rollback; server transactions have a 10-minute auto-rollback timer and pinned client/connection.

### Results grid, editing, import/export

- `DataGrid` renders paginated rows (`pageSize: 50`), global filter, sorting, row selection, inline cell editing, staged inserts/updates/deletes, generated SQL review, revert, and Apply Changes via `/api/db/grid-edit`.
- Grid edits require a primary key for update/delete and are applied in a transaction after validating columns against live table metadata. Inserts work without a primary key.
- Export staging rows/render results to CSV, JSON, and Excel-compatible `.xls` HTML table; copy rows as TSV.
- `ImportDataDialog` accepts pasted/uploaded CSV or a JSON array, previews parsed rows, and inserts up to 500 rows through `/api/db/grid-edit`. The CSV parser is intentionally simple: no full RFC 4180 quoted newline/comma parsing.

### Schema tools and object management

- Create database/schema/table, rename database/schema/table/column, drop schema/table/column, truncate table, and drop database have UI dialogs/confirmations. `TableDesignerDialog` builds a `CREATE TABLE` preview and executes it through `/api/db/query`.
- `SchemaToolsDialog` has two modes: `diagram` (card grid of loaded tables/columns with PK markers, not an auto-laid-out relationship graph) and `compare` (compares loaded tables by name and column counts between two schemas in the current database).
- DDL dialog shows generated/fetched DDL and copies it.
- Drop Database requires typing the database name and is blocked for the configured initial/maintenance database.

### IDE shell and preferences

- Resizable panels with persisted sizes (`explorerWidthPct`, `editorHeightPct`, `rightPanelWidthPct`); left and right tool rails.
- Right tool panel: Structure (selected table columns/indexes/FKs/DDL), Query History (search, re-run, open in console), Files & Consoles, TODO (`-- TODO:`/`FIXME:` scan), SQL Terminal (echoes input and delegates to `runQuery`; output appears in the results/output areas).
- Global command palette/search everywhere via `cmdk`; actions and database-object search.
- Settings dialog with Appearance, Editor, Database, Workspace, General sections; 10 themes; reset preferences.
- Toast notifications via `sonner`; icons via `lucide-react` and `@tabler/icons-react` in shadcn primitives.

## Explicit Limitations and Current Gaps

See [`known-gaps.md`](./known-gaps.md) for the verified list. Highlights:

- No backend adapter for SQLite, SQL Server, or MongoDB despite UI options.
- MySQL/MariaDB adapter is much narrower than PostgreSQL (no stored routine/sequence/type introspection, limited rename/drop/create support, no FK details).
- Some preference switches are persisted but not consumed by runtime behavior.
- `SchemaToolsDialog` diagram is a loaded-card grid, not an entity-relationship graph layout.
- SSRF protection is string-based and lacks DNS/IP resolution checks.
- PostgreSQL `getTableDetails` returns an empty `foreignKeys` array; MySQL `getTableDetails` returns only columns.
- Phase 8 reports record some checks as `NOT RUN`; see [`testing-strategy.md`](./testing-strategy.md).

## Current Product Surface (high level)

- Primary UI route: `/` renders `AppShell` (`app/page.tsx`).
- API prefix: `/api/db/*` with 7 route files.
- State: 5 Zustand stores under `stores/`.
- Database: PostgreSQL 18 and MySQL 8.4/MariaDB 11 test fixtures in `docker-compose.test.yml`.
- Tests: unit (`tests/database-ide.test.ts`), integration (`tests/integration/db-integration.test.ts`), and Playwright E2E (`tests/e2e/datagrip.spec.ts`).
