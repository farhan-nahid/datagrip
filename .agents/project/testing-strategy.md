# Testing Strategy

This project has three test layers. Record every check as `PASS`, `FAIL`, `NOT RUN`, or `BLOCKED`; never report a test as passing unless it was run and observed in the current session. Historical results in `PHASE_8_*.md` are not current evidence.

## Tooling and Commands

| Layer | Runner | Command | Requirements |
| --- | --- | --- | --- |
| Type check | `tsc` via npm script | `npm run typecheck` | Dependencies installed |
| Lint | ESLint flat config | `npm run lint` | Dependencies installed |
| Unit | Vitest (jsdom) | `npx vitest run tests/database-ide.test.ts` | Dependencies installed |
| Integration | Vitest (jsdom) | `npx vitest run tests/integration/db-integration.test.ts` | Docker services up (below) |
| All Vitest | `vitest run` | `npm test` | Runs unit + integration; excludes `tests/e2e/**`; integration fails without DB services |
| E2E | Playwright | `npm run test:e2e` (headed: `test:e2e:headed`, UI: `test:e2e:ui`, report: `test:e2e:report`) | Built app + PostgreSQL fixture + machine-specific bun path; see below |
| Production build | Next build | `npm run build` | Dependencies installed |

Formatting: `npm run format` runs `prettier --write "**/*.{ts,tsx}"`; do not run it wholesale on unrelated files without checking the diff.

## Config Facts

- `vitest.config.ts`: `environment: "jsdom"`, `globals: true`, `exclude: ["node_modules/**", "tests/e2e/**"]`, `testTimeout: 30_000`, alias `@` → repo root. Note the Vite warning about `__dirname` in the config (unsupported native config loader feature); it is a warning, not a failure.
- `playwright.config.ts`: `testDir: "./tests/e2e"`, timeout 45s, `baseURL: "http://127.0.0.1:3000"`, headless, webServer command hardcoded to `/home/farhan/.bun/bin/bun run start -- -p 3000` with `reuseExistingServer: true`. This path is machine-specific; on another machine the E2E webServer block must be adapted (without silently changing app behavior). Tests expect a pre-existing `next start` on port 3000 and the PostgreSQL fixture at `127.0.0.1:54329`.
- `tests/e2e/datagrip.spec.ts` is a single happy-path test: empty state → create PostgreSQL 18 connection (`E2E PostgreSQL 18`, host `127.0.0.1`, port `54329`, db `dg_main`, user `dg_test`, pass `dg_test_password`) → verify explorer → Manage Databases → Apply → Increase Editor Font Size to 14px → switch theme to Dracula → reload and verify persistence. It relies on specific accessible names/ids listed in [`ui-architecture.md`](./ui-architecture.md); preserve them.

## Fixtures — `docker-compose.test.yml`

| Service | Image | Host port | Credentials / database |
| --- | --- | --- | --- |
| `postgres-test` | `postgres:18-alpine` | `127.0.0.1:54329` | user `dg_test`, password `dg_test_password`, db `dg_main` (also creates test-db access; see compose file) |
| `mysql-test` | `mysql:8.4` | `127.0.0.1:33069` | root (`dg_root_password` in integration test) plus `dg_test` user/db per compose |
| `mariadb-test` | `mariadb:11` | `127.0.0.1:33079` | root (`dg_root_password` in integration test) plus `dg_test` user/db per compose |

Start them with Docker Compose (e.g. `docker compose -f docker-compose.test.yml up -d`) before integration tests; stop/clean up afterward. Never point tests at personal/production databases. Do not modify `docker-compose.test.yml` to bypass safety checks.

## Unit Tests — `tests/database-ide.test.ts`

Nine tests in jsdom covering:

1. PostgreSQL identifier quoting (`quotePgIdent`, including embedded quotes).
2. MySQL identifier quoting (`quoteMysqlIdent`, including embedded backticks).
3. Connection payload validation (valid connection accepted; empty name/host rejected).
4. Empty SQL rejection in `queryRequestSchema`.
5. Metadata host blocking (`169.254.169.254`, `metadata.google.internal`) and localhost allowance.
6. Credential sanitization in `sanitizeDbError`.
7. PostgreSQL EXPLAIN JSON parsing with `parseExplainRows`.
8. Preferences store theme/font-size updates persist/update (`usePreferencesStore`).
9. Database visibility via `applySelectedDatabases` toggles local visibility without dropping databases.

When adding behavior in adapters helpers, stores, schemas, or parser, extend this file with focused unit tests. Because stores use `persist`, test isolation should reset localStorage or store state between tests when added.

## Integration Tests — `tests/integration/db-integration.test.ts`

Ten integration tests (describe "Phase 8 Real Database Integration Tests"), session ids `SESSION_A`/`SESSION_B`, configs for PG 18 (54329), MySQL 8.4 (33069), MariaDB 11 (33079). Tests cover:

- PostgreSQL discovery (connect, databases, schemas, tables, columns).
- Create/rename/drop database safely (+ maintenance database drop guard behavior).
- DDL/CRUD/TRUNCATE/EXPLAIN JSON/EXPLAIN ANALYZE execution.
- Query timeout and real `pg_cancel_backend` cancellation, then normal query works.
- Managed transaction isolation/rollback/commit on a pinned client.
- MySQL 8.4 connect/discovery/CRUD/EXPLAIN JSON/cancellation.
- MariaDB 11 connect/discovery.
- Session B blocked from Session A connections and transactions.
- Performance benchmark for connection, discovery, introspection, 2,000-row query.
- Additional safety/metadata assertions as present in the file (10 tests total).

These tests connect to `127.0.0.1` and will fail with `ECONNREFUSED` when Docker services are not running. That is a `BLOCKED` environment state for integration verification; do not claim the integration suite passes unless the services are up and the run is observed. Avoid leaving test databases/tables behind; tests use unique names and cleanup/unique drops where implemented.

## E2E Tests — `tests/e2e/datagrip.spec.ts`

Current spec is a single end-to-end flow. It requires:

1. PostgreSQL fixture running (port 54329).
2. A production build and `next start -p 3000` (Playwright webServer command starts it, but currently hardcodes `/home/farhan/.bun/bin/bun`; the repo lockfile is Bun while npm is also available).
3. Clean browser localStorage/session for the empty-state first assertion (`No database connections`); Playwright creates a fresh context by default.

E2E cannot run in this repo environment unless those prerequisites are satisfied; mark `NOT RUN` or `BLOCKED` with reasons.

## Evidence Conventions

- A check status is one of `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`. Include command, date/time if available, and observed summary.
- Evidence sources:
  - Current-session command output.
  - Root `PHASE_8_INTEGRATION_REPORT.md`, `PHASE_8_E2E_REPORT.md`, `PHASE_8_PERFORMANCE_REPORT.md`, `PHASE_8_SECURITY_REPORT.md` — historical reports with explicit PASS/FAIL/NOT RUN tables. Read them for known gaps, but label them as historical, not current.
- Known historical/current gaps to watch: integration tests need Docker; E2E needs live PG and built server; no `test:e2e` CI config in repo; `tests/integration` executes during `npm test` and causes failures when DBs are down.
- Do not delete or modify `test-results/` trace artifacts unless the task asks; they are ignored by git and not product code.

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
