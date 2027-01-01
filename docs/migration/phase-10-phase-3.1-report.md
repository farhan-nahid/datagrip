# Phase 10 — Phase 3.1 Report: API CI & Security Acceptance Corrections

**Date**: 2026-12-25  
**Branch**: `staging`  
**Base Commit**: `65ef6e4`  
**Scope**: Close remaining Phase 3 acceptance gaps (CI integration, real-DB API integration tests, SSRF connection-lifecycle hardening, original-implementation comparison, and Docker container runtime verification) without starting Phase 4.

---

## 1. GitHub Actions CI Updates

Updated [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) without removing or weakening any existing jobs:

- **`quality` job**: Added `bun --filter @datagrip/api test` alongside `bun run test:unit`.
- **`build` job**: Added `bun run build:api` alongside `bun run build:web`.
- **`integration` job**: Added `bun --filter @datagrip/api test:integration` alongside `bun run test:integration` against the PostgreSQL 18, MySQL 8.4, and MariaDB 11 service containers.
- **`audit` and `e2e` jobs**: Preserved intact.

---

## 2. API Unit & Real-Database Integration Testing

- **Unit Tests (`bun --filter @datagrip/api test`)**:
  - `apps/api/tests/app.test.ts` — Hono app initialization, `/health`, `/health/ready`, 503 topology failure, 404, error sanitization, `X-Request-Id`, CORS.
  - `apps/api/tests/config.test.ts` — Zod environment validation and `single` / `single-instance` deployment topology enforcement.
  - `apps/api/tests/host-policy.test.ts` — SSRF metadata blocking, IPv4/IPv6 classification, DNS rebinding IP pinning, port validation, TLS `servername` preservation, and direct connection-manager bypass prevention.
  - `apps/api/tests/query-pagination.test.ts` — Pagination bounds, `SELECT`/CTE wrapping, multi-statement/DML/`SELECT INTO` exclusion, `hasMore` slicing.
  - `apps/api/tests/database-engine.test.ts` — Connection ownership, pool defaults, adapter selection, Postgres/MySQL quoting & query execution, transaction lifecycle, and query cancellation.
- **Real Database Integration Tests (`bun --filter @datagrip/api test:integration`)**:
  - Added `apps/api/tests/integration/db-engine.integration.test.ts` exercising `apps/api/src/database` directly against live Docker **PostgreSQL 18** (`127.0.0.1:54329`), **MySQL 8.4** (`127.0.0.1:33069`), and **MariaDB 11** (`127.0.0.1:33079`):
    - Host validation & `resolvedAddress` pinning
    - Schema discovery, paginated queries (`hasMore`), transaction begin/insert/rollback/commit
    - Real `pg_cancel_backend` (PostgreSQL) and `KILL QUERY` (MySQL 8.4 / MariaDB 11) cancellation

---

## 3. SSRF & Connection Lifecycle Verification

Reviewed the full connection lifecycle across `apps/api/src/database/host-policy.ts` and `apps/api/src/database/connection-manager.ts`:

- **Hostname resolution before connection creation**: Added `prepareValidatedConnectionConfig()` to validate port (`validatePort`), resolve all DNS answers (`resolveAndValidateHost`), and pin `resolvedAddress` prior to pool/adapter creation.
- **All resolved addresses validated**: `resolveAndValidateHost()` iterates over every DNS record returned by `dns.lookup(..., { all: true, verbatim: true })` and rejects if any address is invalid or matches a cloud metadata endpoint (or private network when `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true`).
- **Validated IP used by drivers + original hostname preserved for TLS**:
  - `getPgPool()` and `getMysqlPool()` connect to `config.resolvedAddress ?? config.host`.
  - When `config.sslMode !== "disable"` and `config.host` is a hostname, `ssl.servername` is set to `config.host` so TLS certificate hostname verification validates against the original hostname while the TCP socket connects to the pinned IP.
- **No bypass path**: Added `assertConfigHostPolicy(config)` inside `registerConnectionConfig()`, `getPgPool()`, `getMysqlPool()`, and `getAdapterForConfig()`, validating `config.port`, `config.host`, and `config.resolvedAddress` (if present). Direct calls with metadata hosts, forged `resolvedAddress`, or invalid ports fail closed.
- **Localhost / Docker support preserved**: `127.0.0.1`, `localhost`, and private ranges remain allowed by default unless `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true` is set.

---

## 4. Original Implementation Comparison

Line-by-line `diff -u` comparison between `apps/web/lib/database/` and `apps/api/src/database/`:

| Module | Parity & Intentional Differences |
| --- | --- |
| `query-pagination.ts` | Identical logic (`DEFAULT_QUERY_RESULT_LIMIT`, `resolveQueryPage`, `wrapSqlForPagination`, `applyResultPagination`). |
| `adapters/row-mapping.ts` | Identical logic (`toCellValue`, `rowToRecord`). |
| `adapters/database-adapter.ts` | Identical interface and `quotePgIdent` / `quoteMysqlIdent`. |
| `adapters/postgres/postgres-adapter.ts` | Identical logic (updated relative imports for `apps/api` folder layout). |
| `adapters/mysql/mysql-adapter.ts` | Identical logic (updated relative imports for `apps/api` folder layout). |
| `host-policy.ts` | Preserved all metadata/IPv4/IPv6/DNS-pinning logic; added `validatePort()` and opt-in `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true` check. |
| `connection-manager.ts` | Preserved pooling, session ownership, SSL/TLS, PG date parsers, MySQL UTC session setup, and adapter selection; uses `__datagripApiDbStore` on `globalThis`, adds `assertConfigHostPolicy()` defense-in-depth, `prepareValidatedConnectionConfig()`, `closeAllPools()`, and `getPoolStats()`. |
| `execution-manager.ts` | Preserved timeouts, cancellation, pinned transactions, idle 10-minute rollback, aborted-PG commit detection, and MySQL/MariaDB timeout variable differences; uses `__datagripApiExecStore` on `globalThis`, adds `cleanupAllManagedState()` and `getExecutionStats()` for graceful shutdown and readiness. |

---

## 5. Verification & Test Results

| Check | Command | Status | Details |
| --- | --- | --- | --- |
| Lockfile integrity | `bun install --frozen-lockfile` | **PASS** | 436 installs checked across 545 packages (no changes) |
| Linter & formatter | `bun run lint` (`biome check .`) | **PASS** | 142 files checked, 0 errors |
| Typecheck | `bun run typecheck` | **PASS** | `@datagrip/contracts`, `@datagrip/api`, `@datagrip/web` all passed |
| Web unit tests | `bun run test:unit` | **PASS** | 41/41 tests passed (`tests/database-ide.test.ts`: 27, `tests/contracts.test.ts`: 14) |
| API unit tests | `bun --filter @datagrip/api test` | **PASS** | 33/33 tests passed across 5 files (including new SSRF/TLS/bypass regression tests) |
| Web production build | `bun run build:web` | **PASS** | Next.js 16.5.1 Turbopack build succeeded |
| API production build | `bun run build:api` | **PASS** | `bun build` bundled 338 modules (`dist/index.js`, 1.86 MB) |
| API DB integration tests | `bun --filter @datagrip/api test:integration` | **PASS** | 3/3 tests passed against live PostgreSQL 18, MySQL 8.4, and MariaDB 11 |
| Web DB integration tests | `bun run test:integration` | **PASS** | 32/32 tests passed against live PostgreSQL 18, MySQL 8.4, and MariaDB 11 |
| Dependency audit | `bun run audit` | **PASS** | 0 vulnerabilities found across 510 packages |
| Playwright E2E tests | `bun run test:e2e` | **FAIL (env)** | 38 passed (all Chromium & Firefox specs); 9 WebKit tests failed due to missing host OS libs (`libavif16`, `libmanette-0.2-0`); CI installs `--with-deps` |
| API Docker build & runtime health | `docker build -f apps/api/Dockerfile -t datagrip-api:phase3.1 .` + `docker run` | **PASS** | Container started cleanly; `GET /health` → `200`, `GET /health/ready` → `200` |

---

## 6. Remaining Limitations

- **WebKit Playwright OS Dependencies on Local Host**: Local Linux host lacks `libavif16` and `libmanette-0.2-0`; CI runs `bunx playwright install --with-deps chromium firefox webkit`.
- **Phase 4 Scope Deferred**: `/api/db/*` HTTP endpoints remain in `apps/web` until Phase 4.
