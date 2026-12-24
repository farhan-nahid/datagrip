# Testing Instructions

Reference: [`../project/testing-strategy.md`](../project/testing-strategy.md), [`../standards/testing-evidence.md`](../standards/testing-evidence.md), skill [`../skills/write-and-run-tests/SKILL.md`](../skills/write-and-run-tests/SKILL.md).

## Commands That Exist

- `npm run typecheck` → `tsc --noEmit`.
- `npm run lint` → `eslint`.
- `npm run format` → Prettier write (only when intended).
- `npx vitest run tests/database-ide.test.ts` → 9 unit tests (jsdom). `npm test` → all Vitest tests including integration; integration files need Docker DBs.
- `npx vitest run tests/integration/db-integration.test.ts` → 10 integration tests; requires Docker services.
- `npm run build`, `npm run test:e2e` (and `:headed`, `:ui`, `:report`) for production/E2E; see prerequisites below.
- Do not invoke nonexistent scripts like `test:integration`.

## Unit Tests (`tests/database-ide.test.ts`)

- Pure jsdom tests covering quoting helpers, Zod schemas, host policy blocking, error sanitization, EXPLAIN parser, preferences store updates, and database visibility store behavior.
- Add tests here for helpers/schemas/stores/parser changes. Use existing describe/it style; import from `@/...`.
- For store tests, account for `localStorage` persistence; isolate state between tests if adding more.

## Integration Tests (`tests/integration/db-integration.test.ts`)

- Real PostgreSQL 18 (`127.0.0.1:54329`), MySQL 8.4 (`127.0.0.1:33069`), MariaDB 11 (`127.0.0.1:33079`) fixtures from `docker-compose.test.yml`.
- Uses `SESSION_A`/`SESSION_B` to assert cross-session rejection, cancellation via `pg_cancel_backend`, transactions on pinned clients, timeouts, EXPLAIN JSON parsing, MySQL/MariaDB discovery/CRUD, and a benchmark.
- Before running: start fixtures (`docker compose -f docker-compose.test.yml up -d`), verify containers healthy. Clean up (`down`) when done if appropriate.
- If Docker/daemon/services unavailable, the suite fails with `ECONNREFUSED`. Report status as `BLOCKED` (environment) or `FAIL` (observed test failure) honestly; do not say it passed.
- Do not modify fixtures to point at real databases; unique temp database names and cleanup are required for new tests.

## E2E (`tests/e2e/datagrip.spec.ts`)

- Single happy-path test: empty state (`No database connections`), create PG 18 connection via form ids, "Connect & Discover", explorer text, "Manage Databases" → "Apply", font size tooltip click → `14px`, theme "Select Theme" → "Dracula", reload persistence.
- Prerequisites: PostgreSQL fixture running; app built (`npm run build`); server reachable at `http://127.0.0.1:3000`; `playwright.config.ts` webServer command hardcodes `/home/farhan/.bun/bin/bun run start -- -p 3000`. Adapt only if explicitly tasked with portability.
- Preserve tested labels/ids when editing UI. Fresh Playwright context ensures empty localStorage; if reusing state, expectations may fail.
- Mark `NOT RUN`/`BLOCKED` when prerequisites are unavailable; historical `PHASE_8_E2E_REPORT.md` is not current evidence.

## Evidence and Reporting

- Use only statuses `PASS`, `FAIL`, `NOT RUN`, `BLOCKED`. Include command, observed summary, and reason for `BLOCKED`/`NOT RUN`.
- Capture enough output to verify (test counts, failure reason), trim verbose logs when reporting.
- Do not re-run destructive DB operations against non-fixture databases to make tests pass.
- Use [`../templates/test-report.md`](../templates/test-report.md) for structured evidence.

## Related

- [`typecheck-lint-format.md`](./typecheck-lint-format.md)
- [`../workflows/database-integration-verification.md`](../workflows/database-integration-verification.md)
- [`../workflows/e2e-verification.md`](../workflows/e2e-verification.md)
