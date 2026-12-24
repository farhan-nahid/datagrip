# Testing Strategy

This project has three test layers. Record every check as `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED`; never report a test as passing unless it was run and observed in the current session. Historical results in `PHASE_8_*.md` are not current evidence.

## Tooling and Commands

| Layer | Runner | Command | Requirements |
| --- | --- | --- | --- |
| Type check | `tsc` via npm script | `npm run typecheck` | Dependencies installed |
| Lint | ESLint flat config | `npm run lint` | Dependencies installed |
| Unit | Vitest (jsdom) | `npx vitest run tests/database-ide.test.ts` | Dependencies installed |
| Integration | Vitest (jsdom) | `npx vitest run tests/integration/db-integration.test.ts` and `npx vitest run tests/integration/phase9-hardening.test.ts` | Docker services up (below) |
| All Vitest | `vitest run` | `npm test` | Runs unit + both integration files; excludes `tests/e2e/**`; integration fails without DB services |
| E2E | Playwright | `npm run test:e2e` (headed: `test:e2e:headed`, UI: `test:e2e:ui`, report: `test:e2e:report`) | Built app + all three Docker fixtures + machine-specific bun path; see below |
| Performance benchmark | Bun script | `bun scripts/phase9-benchmark.ts` | Built app, PG Docker fixture, writable root for `PHASE_9_PERFORMANCE_RESULTS.json` |
| Production build | Next build | `npm run build` | Dependencies installed |

Formatting: `npm run format` runs `prettier --write "**/*.{ts,tsx}"`; do not run it wholesale on unrelated files without checking the diff.

## Config Facts

- `vitest.config.ts`: `environment: "jsdom"`, `globals: true`, `exclude: ["node_modules/**", "tests/e2e/**"]`, `testTimeout: 30_000`, `fileParallelism: false` (integration files share real DB fixtures/global state), alias `@` → repo root. Note the Vite warning about `__dirname` in the config (unsupported native config loader feature); it is a warning, not a failure.
- `playwright.config.ts`: `testDir: "./tests/e2e"`, `timeout: 60_000`, `expect.timeout: 15_000`, `baseURL: "http://127.0.0.1:3000"`, headless, webServer command hardcoded to `/home/farhan/.bun/bin/bun run start -- -p 3000`, `reuseExistingServer: false`, with env `ALLOWED_DB_HOSTS=127.0.0.1,localhost` and `DATAGRIP_DEPLOYMENT_MODE=single-instance`. This path is machine-specific; on another machine the E2E webServer block must be adapted (without silently changing app behavior). The build must be regenerated before E2E when app code changes.
- `tests/e2e/datagrip.spec.ts` is the original happy-path test: empty state → create PostgreSQL 18 connection (`E2E PostgreSQL 18`, host `127.0.0.1`, port `54329`, db `dg_main`, user `dg_test`, pass `dg_test_password`) → verify explorer → Manage Databases → Apply → Increase Editor Font Size to 14px → switch theme to Dracula → reload and verify persistence. It relies on specific accessible names/ids listed in [`ui-architecture.md`](./ui-architecture.md); preserve them.
- Do not run `bun run lint` concurrently with Playwright: Playwright clears `test-results/`, which can race ESLint scanning the directory. Run checks sequentially or wait for E2E to finish.

## Fixtures — `docker-compose.test.yml`

| Service | Image | Host port | Credentials / database |
| --- | --- | --- | --- |
| `postgres-test` | `postgres:18-alpine` | `127.0.0.1:54329` | user `dg_test`, password `dg_test_password`, db `dg_main` (also creates test-db access; see compose file) |
| `mysql-test` | `mysql:8.4` | `127.0.0.1:33069` | root (`dg_root_password` in integration test) plus `dg_test` user/db per compose |
| `mariadb-test` | `mariadb:11` | `127.0.0.1:33079` | root (`dg_root_password` in integration test) plus `dg_test` user/db per compose |

Start them with Docker Compose (e.g. `docker compose -f docker-compose.test.yml up -d`) before integration tests; stop/clean up afterward. Never point tests at personal/production databases. Do not modify `docker-compose.test.yml` to bypass safety checks.

## Unit Tests — `tests/database-ide.test.ts`

Nineteen tests in jsdom covering:

1. PostgreSQL identifier quoting (`quotePgIdent`, including embedded quotes).
2. MySQL identifier quoting (`quoteMysqlIdent`, including embedded backticks).
3. Connection payload validation (valid connection accepted; empty name/host rejected).
4. Empty SQL rejection in `queryRequestSchema`.
5. Cloud metadata SSRF host blocking (`169.254.169.254`, `metadata.google.internal`) and unallowlisted `localhost` rejection.
6. Credential sanitization in `sanitizeDbError`.
7. CSRF accepts same-origin mutation requests (with and without `Sec-Fetch-Site: same-origin`).
8. CSRF rejects missing, malformed, `null`, credentialed, path-bearing, and non-HTTP(S) `Origin` headers.
9. CSRF rejects cross-origin, cross-scheme, cross-site (`Sec-Fetch-Site`), comma/invalid Host, and missing Host.
10. Host policy blocks loopback/private/link-local/multicast/CGNAT/documentation/unreserved and IPv6 ULA/link-local/multicast/NAT64/6to4/IPv4-mapped literal ranges by default.
11. Metadata endpoints (`169.254.169.254`, `fd00:ec2::254`, `metadata.google.internal`) remain blocked even when explicitly allowlisted.
12. Private/loopback hosts allowed only with explicit `ALLOWED_DB_HOSTS`; public IPs allowed in non-production; unallowlisted private IPs still rejected.
13. Production requires `ALLOWED_DB_HOSTS` for public hosts.
14. DNS resolution validates all answers, rejects mixed public/private answers and metadata/loopback answers, and returns a pinned validated address/family.
15. Allowlisted `localhost` resolves both families, validates both, and pins IPv4 preferentially.
16. Unsupported multi-instance deployment topology fails closed; default/single is accepted.
17. PostgreSQL EXPLAIN (FORMAT JSON) parser builds tree nodes with expected actual rows/cost.
18. Preferences store theme/font-size updates persist/update (`usePreferencesStore`).
19. Database visibility via `applySelectedDatabases` toggles local visibility without dropping databases.

When adding behavior in adapters helpers, stores, schemas, or parser, extend this file with focused unit tests. Because stores use `persist`, test isolation should reset localStorage or store state between tests when added.

## Integration Tests — Real Docker Fixtures

Two files connect to `127.0.0.1` and fail with `ECONNREFUSED` when Docker services are not running. That is a `BLOCKED` environment state; do not claim integration passes unless fixtures are healthy and the run is observed. Avoid leaving test databases/tables behind; tests use unique names and cleanup where implemented.

### `tests/integration/db-integration.test.ts` (10 tests)

Describe "Phase 8 Real Database Integration Tests", session ids `SESSION_A`/`SESSION_B`, configs for PG 18 (54329), MySQL 8.4 (33069), MariaDB 11 (33079). Tests cover:

- PostgreSQL discovery (connect, databases, schemas, tables, columns).
- Create/rename/drop database safely.
- DDL/CRUD/TRUNCATE/EXPLAIN JSON/EXPLAIN ANALYZE execution.
- Query timeout and real `pg_cancel_backend` cancellation, then normal query works.
- Managed transaction isolation/rollback/commit on a pinned client.
- MySQL 8.4 connect/discovery/CRUD/EXPLAIN JSON/cancellation.
- MariaDB 11 connect/discovery.
- Session B blocked from Session A connections and transactions.
- SSRF cloud metadata blocking and credential sanitization.
- Basic performance benchmark for connection, discovery, introspection, 2,000-row query.

### `tests/integration/phase9-hardening.test.ts` (15 tests)

Real-DB hardening across PG 18, MySQL 8.4, MariaDB 11:

- PostgreSQL restores `statement_timeout`/`search_path` on the same pooled connection after timeout/schema override.
- PostgreSQL transaction-local per-statement timeout uses captured base timeout; commit of an aborted transaction is rejected; subsequent use reports inactive.
- Real `pg_cancel_backend` maps to `"Query cancelled by user."` and leaves pool healthy.
- Simultaneous cancel/timeout races settle truthfully and leave pool healthy.
- Cancel failures reported truthfully for unknown/completed/unauthorized/rejected backend searches.
- PostgreSQL transaction ownership, connection-loss (`pg_terminate_backend`) destroys transaction and cleanup; standalone client destroyed on connection loss.
- Abandoned transaction auto-rollback after real 10-minute idle window using fake timers for `setTimeout`/`clearTimeout`; activity resets timer; no `idle in transaction` sessions remain.
- Disconnect rolls back all session transactions and removes ownership.
- MySQL 8.4 and MariaDB 11: session timeout variable isolation/restoration across pool reuse, real cancel + cancel/timeout race + truthful failures, ownership-safe commit/rollback, timeout isolation inside transaction, connection-loss cleanup.
- Uses expensive SELECTs on MySQL/MariaDB rather than `SLEEP()` for timeout/cancel tests because interrupted `SLEEP()` can return normally.

## E2E Tests — Phase 9

All require Docker fixtures (PG 54329, MySQL 33069, MariaDB 33079), production build, and Playwright server env. Use fresh contexts per test by default; UI specs are serial where needed.

- `tests/e2e/datagrip.spec.ts` (1 test): original PostgreSQL connect/theme/font-size/reload persistence flow.
- `tests/e2e/phase9-api.spec.ts` (11 tests): HTTP-level tests for PostgreSQL/MySQL/MariaDB composite-PK grid-edit CRUD and value coercion (NULL/JSON/date/timestamp/decimal/binary), rejection of no-PK updates/deletes, invalid columns, conflicting PKs, stale/concurrent modification detection and batch rollback; plus missing/cross-origin CSRF rejection and cross-session isolation across connections/query/cancel/transaction/grid-edit.
- `tests/e2e/phase9-ui.spec.ts` (8 tests, IDs E2E-UI-01..08): PostgreSQL Ctrl+Enter/format/save/cancel/SQL error handling; PostgreSQL reload/password-free persistence/wrong-password/reconnect; MySQL connect/query; database visibility toggles without dropping; manual transaction commit/rollback; Data Grid update/insert/delete/apply and stale failure; create/rename/drop database and table dialogs; cross-session isolation and panel resize persistence across reload.

Helpers in `phase9-ui.spec.ts` use clipboard paste for multiline SQL because Monaco auto-closes parentheses with `keyboard.insertText`; use regex context-menu names because accessible labels include shortcut text; locate grid rows by PK cell value after apply because PostgreSQL heap order may change.

## Performance Benchmark — `scripts/phase9-benchmark.ts`

Run after `bun run build` with PG fixture up and port 3100 free: `bun scripts/phase9-benchmark.ts`. It seeds `p9_bench_rows` with 500,000 rows, starts a production server on port 3100 with `ALLOWED_DB_HOSTS=127.0.0.1,localhost` and `DATAGRIP_DEPLOYMENT_MODE=single-instance`, drives fresh Chromium contexts per row count (2,000/50,000/100,000/500,000), and writes `PHASE_9_PERFORMANCE_RESULTS.json`.

Measured: backend `result.executionTimeMs`, raw response bytes (Resource Timing `decodedBodySize`), encoded bytes, fetch/JSON parse/render timings, CDP JS heap (`Runtime.getHeapUsage`) before/after forced GC, Next Page latency (50-row page), UI Stop click-to-idle, and backend cancel API ack/settle/truthfulness. It does not measure server RSS/CPU or browser metrics outside CDP JS heap; report only observed values.

## Evidence Conventions

- A check status is one of `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`. Include command, date/time if available, and observed summary.
- Evidence sources:
  - Current-session command output.
  - Root Phase 9 reports: `PHASE_9_SECURITY_REPORT.md`, `PHASE_9_INTEGRATION_REPORT.md`, `PHASE_9_E2E_REPORT.md`, `PHASE_9_PERFORMANCE_REPORT.md`, and raw `PHASE_9_PERFORMANCE_RESULTS.json`. Earlier `PHASE_8_*` reports are not present in this repo snapshot and must not be cited as evidence.
- Known current gaps to watch: integration tests need Docker; E2E needs live PG/MySQL/MariaDB fixtures and built server; no CI workflow in repo; `vitest run` includes integration and fails when DBs are down; `test-results/` is cleared/recreated by Playwright and should not be run concurrently with lint.
- Do not commit new Playwright artifacts. The repo tracks an old `test-results/.../trace.zip` from the initial commit; restore/avoid deleting it accidentally in unrelated work, but expect Playwright to clear the directory when it runs.

## Recommended Verification Matrix by Change Type

| Change type | Minimum checks |
| --- | --- |
| Docs-only (`.agents/**`) | Link/path validation, `git status` to confirm no app code changed |
| UI component/dialog | `npm run typecheck`, `npm run lint`, unit tests if logic touched, manual/E2E where possible |
| API route/schema/security | `npm run typecheck`, `npm run lint`, unit tests, integration tests with Docker services, security review checklist |
| Adapter/database execution | typecheck, lint, unit, full integration suite against PG/MySQL/MariaDB fixtures |
| Store/persistence | typecheck, lint, unit tests for store behavior, verify localStorage shape/migration |
| Full release check | typecheck, lint, unit, integration with Docker, build, E2E with fixture and server |

There is currently no dedicated integration npm script; use `npx vitest run tests/integration/db-integration.test.ts` with Docker services running.
