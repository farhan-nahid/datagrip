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
- **MariaDB timeout implementation differs from MySQL:** `execution-manager` uses `SET SESSION max_statement_time` (seconds, 3 decimals) for MariaDB and `SET SESSION max_execution_time` (milliseconds) for MySQL. Both are restored after execution and covered by Phase 9 integration tests. MySQL/MariaDB `SLEEP()` can return normally when interrupted by timeout or `KILL QUERY`; use an expensive SELECT for timeout/cancel verification.
- **MySQL multi-statements disabled** (no `multipleStatements`); running SQL scripts with multiple statements in one editor run may fail on MySQL/MariaDB while PostgreSQL may accept multi-statement queries depending on driver call. Do not promise script execution parity.

## Security / Host Policy

- Host policy is implemented in `lib/database/host-policy.ts`. `resolveAndValidateHost` is called by connection APIs before adapters/pools use a host; it validates literal IPs and every DNS answer, rejects mixed public/private DNS answers, blocks loopback/private/link-local/multicast/CGNAT/documentation/reserved and IPv6 ULA/link-local/multicast/NAT64/6to4 and IPv4-mapped forms by default, and pins one validated address/family into pool config (`resolvedAddress`/`resolvedFamily`) to prevent DNS rebinding. Private/loopback hosts require explicit `ALLOWED_DB_HOSTS`; cloud metadata hostnames/IPs are always blocked even when allowlisted. In production public hosts require `ALLOWED_DB_HOSTS` unless `ALLOW_ANY_DB_HOST=true`; `ALLOW_ANY_DB_HOST` does not bypass blocked private/loopback/metadata ranges.
- DNS resolution relies on the Node host resolver (`dns.lookup`). A compromised local resolver or OS-level routing after validation could still affect traffic to the pinned IP; there is no network egress firewall in this app. Also DB connections are still allowed to arbitrary ports in 0–65535 on a validated host.
- There is no authentication or user account system; the cookie is an anonymous session identifier with `httpOnly`/`sameSite`/`secure` flags. Anyone who can reach the app can attempt connections subject to host policy. Do not expose on untrusted networks without auth.
- Strict CSRF checks reject missing/malformed/null/credentialed/path-bearing `Origin`, cross-origin/scheme, cross-site `Sec-Fetch-Site`, and invalid/missing `Host` on every mutation route. JSON request bodies are capped at 2 MB after UTF-8 byte counting; malformed/empty bodies are rejected.
- `connectionUrl` is persisted in localStorage as entered. Do not store secrets in it or claim URLs are stripped. Other connection fields persisted include host, port, database, username, name, SSL mode.
- `sanitizeDbError` redacts URL credentials and `password=` params; other driver error text could still contain schema details. Do not expand error disclosure without review.
- **Deployment topology:** all connection configs, pools, active queries, and managed transactions live in process memory and support exactly one application instance. `DATAGRIP_DEPLOYMENT_MODE` rejects other values with HTTP 503. Horizontal scaling/multi-worker/serverless instances are unsupported and would require shared state plus cross-instance cancel/transaction routing. Do not deploy with multiple app replicas.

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
- **Large result sets are fully materialized and transferred:** `/api/db/query` returns all rows in one JSON response; the browser stores the full result in memory and only client-side paginates the rendered table to 50 rows. Persistent localStorage partializer strips `lastResult` from editor tabs, but the active in-memory result remains large (~114 MiB JS heap delta measured after GC for 500,000 rows in the Phase 9 benchmark; ~50 MiB response payload). There is no server-side cursor/streaming/chunked fetch or query result row cap. Add limits/streaming before exposing to very large datasets or low-memory clients.
- **Grid edit `expectedValues` is optional in the API:** DataGrid sends expected values for changed columns (and all row columns on delete), but direct API callers that omit `expectedValues` only get PK-based matching and no stale/concurrent modification protection beyond matching PK. The browser UI test covers stale edits while the DataGrid path includes expectations; do not claim all API callers have optimistic concurrency unless they send expected values. Updates/deletes require a PK; invalid/unknown columns are explicitly rejected; batches are atomic and roll back on stale/error.- **`@testing-library/react` installed but unused** by current tests; tests are pure function/store tests in jsdom.
- **`hooks/` is empty** (`.gitkeep` only).
- **Root `README.md`** is generic Next.js/shadcn boilerplate and inaccurate for this app.

## Verification Gaps and Current Coverage

- Docker fixtures are required for `vitest run` (`tests/integration/db-integration.test.ts` and `tests/integration/phase9-hardening.test.ts`); without them integration fails with connection errors. Mark integration status `BLOCKED`/`FAIL` appropriately; do not claim the full suite passes if fixtures are down.
- Phase 9 coverage present in repo: `tests/database-ide.test.ts` (unit/security), `tests/integration/db-integration.test.ts` (Phase 8 real-DB), `tests/integration/phase9-hardening.test.ts` (real PG 18/MySQL 8.4/MariaDB 11 timeout/cancel/transaction hardening), `tests/e2e/phase9-api.spec.ts` (HTTP grid-edit/CSRF/isolation), `tests/e2e/phase9-ui.spec.ts` (UI E2E-UI-01..08), and existing `tests/e2e/datagrip.spec.ts`.
- Playwright E2E requires a prior production build (`bun run build`), Docker fixtures, and the hardcoded `/home/farhan/.bun/bin/bun run start -- -p 3000` webServer command (with `ALLOWED_DB_HOSTS` and single-instance env). Do not run lint concurrently with Playwright because Playwright clears `test-results/` while ESLint scans it. E2E results are recorded in `PHASE_9_E2E_REPORT.md`; rerun to confirm on a new session.
- Performance benchmark is `bun scripts/phase9-benchmark.ts` (after production build + PG fixture); results are written to `PHASE_9_PERFORMANCE_RESULTS.json` and summarized in `PHASE_9_PERFORMANCE_REPORT.md`. It covers PostgreSQL only, one run per row count (2k/50k/100k/500k), Chromium headless, local Docker; it does not measure server RSS, CPU, MySQL/MariaDB large results, concurrent users, or network latency.
- `PHASE_8_*` reports referenced by older docs are not present in this repo snapshot; do not cite them as evidence. Current Phase 9 reports are `PHASE_9_SECURITY_REPORT.md`, `PHASE_9_INTEGRATION_REPORT.md`, `PHASE_9_E2E_REPORT.md`, and `PHASE_9_PERFORMANCE_REPORT.md`.
- No CI workflow files were observed in the repo root; there is no automated pipeline to rely on.
- Known lint warning (not error): React Compiler incompatible-library warning for `form.watch` in `components/connections/connection-dialog.tsx` (~line 194). Do not "fix" by refactoring form behavior unless the task includes it.

## Cleanup and Environment Notes

- `test-results/` contains a tracked Playwright trace artifact from the initial commit and Playwright also writes `.last-run.json`/run directories when executed. Avoid committing new Playwright artifacts; do not delete the tracked trace as part of unrelated work.
- Docker binaries may be present while daemon/services are stopped (observed `docker ps` empty, `/usr/bin/docker` present). Starting services requires a running daemon and may be unavailable in the environment.
- Server-side connection/execution maps live only in `globalThis` process memory (restart/multi-worker limitations documented in [`database-layer.md`](./database-layer.md)).
