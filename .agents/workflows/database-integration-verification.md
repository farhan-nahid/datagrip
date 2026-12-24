# Workflow: Database Integration Verification

How to run and extend real-database integration checks using Docker fixtures and report evidence honestly.

## Prerequisites

- Docker binaries/daemon available; repo `docker-compose.test.yml` defines:
  - `postgres-test` (`postgres:18-alpine`) → `127.0.0.1:54329`, user `dg_test`, password `dg_test_password`, db `dg_main`.
  - `mysql-test` (`mysql:8.4`) → `127.0.0.1:33069`, root `dg_root_password` plus `dg_test`.
  - `mariadb-test` (`mariadb:11`) → `127.0.0.1:33079`, root `dg_root_password` plus `dg_test`.
- Node dependencies installed (`npm`/`bun`). Integration test file: `tests/integration/db-integration.test.ts` (10 tests). Reference [`../project/testing-strategy.md`](../project/testing-strategy.md).

## Steps

1. Check current state: `docker ps` / `docker compose -f docker-compose.test.yml ps`. If Docker daemon is unavailable, stop and record integration verification as `BLOCKED` with the exact error; do not claim pass.
2. Start services: `docker compose -f docker-compose.test.yml up -d` (or project convention) and wait until Postgres/MySQL/MariaDB are accepting connections. Check compose file for exact service names/health behavior.
3. Run `npx vitest run tests/integration/db-integration.test.ts` (there is no dedicated npm script). Capture summary.
4. Interpret failures:
   - `ECONNREFUSED 127.0.0.1:54329/33069/33079` → services not ready/running; environment issue, report `BLOCKED` or `FAIL` accurately.
   - Assertion failures indicate real regressions; inspect test names (discovery, temp DB rename/drop, DDL/CRUD/EXPLAIN, timeout/cancel, transaction rollback/commit, MySQL/MariaDB discovery, session isolation, benchmark).
5. Add tests for new DB behavior with unique temp database/table names and cleanup; use only fixture credentials; avoid destructive operations outside fixture DBs.
6. Stop/clean up services you started (`docker compose -f docker-compose.test.yml down`), verify no stray test databases if relevant.
7. Report commands, fixture status, per-test results, and statuses. Cite current output, not `PHASE_8_INTEGRATION_REPORT.md` (historical). Use [`../templates/test-report.md`](../templates/test-report.md).

## Notes and Known Behavior

- `npm test` (`vitest run`) also loads integration tests because only `tests/e2e/**` is excluded; when Docker is down, the integration portion fails unexpectedly if you only meant unit tests. Use `npx vitest run tests/database-ide.test.ts` for unit-only.
- Vite warning about `__dirname` in `vitest.config.ts` is a config warning, not a test failure.
- Integration tests register configs under `SESSION_A`/`SESSION_B` in `beforeAll` and clean up in `afterAll`; keep session isolation assertions intact.

## Related

- [`database-feature-delivery.md`](./database-feature-delivery.md)
- [`e2e-verification.md`](./e2e-verification.md)
- [`../skills/write-and-run-tests/SKILL.md`](../skills/write-and-run-tests/SKILL.md)
- [`../instructions/testing.md`](../instructions/testing.md)
