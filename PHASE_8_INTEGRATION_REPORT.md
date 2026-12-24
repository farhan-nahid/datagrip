# Phase 8 Integration Report

**Date:** 2026-12-24  
**Test Environment:** Docker Compose (`docker-compose.test.yml`) bound to `127.0.0.1` only:
- `postgres:18-alpine` (`127.0.0.1:54329`)
- `mysql:8.4` (`127.0.0.1:33069`)
- `mariadb:11` (`127.0.0.1:33079`)

## Bug Found & Fixed During Integration Testing
- **MySQL 8.4 `caching_sha2_password` Failure (`lib/database/connection-manager.ts`):**
  - Initial MySQL 8.4 test failed with: `Server requested authentication using caching_sha2_password, which needs the server's RSA public key... set allowPublicKeyRetrieval to true`.
  - **Fix:** Updated `getMysqlPool` in `lib/database/connection-manager.ts` to set `allowPublicKeyRetrieval: config.sslMode === "disable"` and configure `ssl` when `sslMode !== "disable"`. Re-ran integration tests and all MySQL 8.4 tests passed.

## Integration Test Matrix (`tests/integration/db-integration.test.ts`)

| Test ID | Description | Expected Result | Actual Result | Status | Relevant Files |
|---|---|---|---|---|---|
| INT-PG-01 | PostgreSQL 18 connect, `discoverDatabases`, `getSchemas` | Connects, returns `PostgreSQL 18`, finds `dg_main` & `public` | Connected, `dg_main` and `public` discovered | **PASS** | `lib/database/adapters/postgres-adapter.ts` |
| INT-PG-02 | PostgreSQL `CREATE DATABASE`, `RENAME DATABASE`, `DROP DATABASE` | Temp DB created, renamed, and dropped cleanly | Temp DB created, renamed, and dropped | **PASS** | `lib/database/adapters/postgres-adapter.ts`, `lib/database/connection-manager.ts` |
| INT-PG-03 | PostgreSQL `CREATE TABLE`, `INSERT`, `SELECT`, `UPDATE`, `TRUNCATE`, `DROP`, `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` | All CRUD + JSON plan parsed (`Seq Scan`, `actualRows=2`) | Passed with `actualRows=2` | **PASS** | `lib/database/adapters/postgres-adapter.ts`, `lib/database/explain-parser.ts` |
| INT-PG-04 | PostgreSQL query timeout (`500ms`) & `pg_cancel_backend` cancellation | Timeout rejects; `pg_cancel_backend` cancels `pg_sleep(5)`; subsequent `SELECT 1` succeeds | Timeout rejected, cancellation confirmed, `SELECT 1` returned `1` | **PASS** | `lib/database/execution-manager.ts` |
| INT-TX-01 | PostgreSQL pinned-client transaction `BEGIN` -> `INSERT` -> `ROLLBACK` & `COMMIT` | Rolled-back row absent; committed row persists | Rolled-back row absent (`0`), committed row present (`1`) | **PASS** | `lib/database/execution-manager.ts` |
| INT-MY-01 | MySQL 8.4 connect, `SHOW DATABASES`, CRUD, `EXPLAIN FORMAT=JSON`, `KILL QUERY` | Connects, discovers `dg_main`, parses JSON plan, cancels `SLEEP(5)` | Passed after `allowPublicKeyRetrieval` fix | **PASS** | `lib/database/adapters/mysql-adapter.ts`, `lib/database/connection-manager.ts` |
| INT-MA-01 | MariaDB 11 connect & `SHOW DATABASES` | Connects and discovers `dg_main` | Connected and discovered `dg_main` | **PASS** | `lib/database/adapters/mysql-adapter.ts` |
| INT-DG-01 | Data Grid `/api/db/grid-edit` composite PK & no-PK table HTTP end-to-end | Rejects no-PK updates, applies composite PK batch | Not executed via HTTP route in automated suite | **NOT RUN** | `app/api/db/grid-edit/route.ts` |
| INT-TX-02 | Simulated abandoned transaction 10-min auto-rollback timer | Auto-rollbacks after 10 min | Timer configured in `execution-manager.ts`; not waited 10 min in test | **NOT RUN** | `lib/database/execution-manager.ts` |
