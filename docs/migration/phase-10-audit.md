# Phase 10 Audit: Frontend / Backend Separation

**Date**: 2026-12-25
**Repository**: `farhan-nahid/datagrip`
**Scope**: Complete pre-migration audit prior to splitting the monolithic Next.js 16 application into a Bun workspaces monorepo (`apps/web` + `apps/api` + `packages/contracts` + `packages/config`).

---

## 1. Complete API Endpoint Inventory

All current backend endpoints are Next.js App Router route handlers under `app/api/db/`. No Next.js Server Actions (`"use server"`) or Server Components performing direct database operations exist in the repository.

| Endpoint | Methods | Source File | Responsibility | Auth / Security Gate |
| --- | --- | --- | --- | --- |
| `/api/db/connections` | `POST`, `DELETE` | `app/api/db/connections/route.ts` | `POST`: test, connect, or disconnect a data source; resolves `connectionUrl`, pins DNS via `resolveAndValidateHost`, registers session-owned config, attaches `datagrip_session` cookie. `DELETE ?id=`: rolls back active transactions and removes connection/pools. | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit` (2 MB), `connectionActionSchema`, `assertSupportedDeploymentTopology` |
| `/api/db/discover` | `POST` | `app/api/db/discover/route.ts` | Lazy metadata & DDL discovery (`databases`, `schemas`, `schemaObjects`, `columns`, `properties`, `ddl`). | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `discoverRequestSchema`, session-owned `getConnectionConfig` |
| `/api/db/objects` | `POST` | `app/api/db/objects/route.ts` | DDL object mutations (`create`, `rename`, `drop`, `truncate`) for database, schema, table, view, column. | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `objectsRequestSchema`, session-owned `getConnectionConfig` |
| `/api/db/query` | `POST` | `app/api/db/query/route.ts` | Executes SQL (standalone or inside `transactionId`), applies timeout, schema `search_path`, and server-side pagination (`limit`/`offset`). Sets `runtime = "nodejs"`, `maxDuration = 60`. | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `queryRequestSchema`, session-owned `getConnectionConfig` |
| `/api/db/query/cancel` | `POST` | `app/api/db/query/cancel/route.ts` | Cancels an active query by `executionId` (`pg_cancel_backend` / `KILL QUERY`). | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `cancelSchema`, session ownership check in `cancelActiveQuery` |
| `/api/db/transaction` | `POST` | `app/api/db/transaction/route.ts` | Explicit transaction lifecycle (`begin`, `commit`, `rollback`) using pinned DB client/connection. | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `txSchema`, session ownership check |
| `/api/db/grid-edit` | `POST` | `app/api/db/grid-edit/route.ts` | Atomic transactional batch of `insert`, `update`, `delete` (max 500 ops) with live column validation, composite PK enforcement, value coercion, and `expectedValues` stale-row detection (`409`). | `verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, `gridEditRequestSchema`, session-owned `getConnectionConfig` |

---

## 2. Backend Logic Inventory

All server-side business logic, database drivers, and security utilities currently reside under `lib/database/` and `app/api/db/`:

| Module | Path | Responsibilities | Target Location |
| --- | --- | --- | --- |
| API Security | `lib/database/api-security.ts` | Zod schemas (`connectionConfigSchema`, `connectionActionSchema`, `discoverRequestSchema`, `queryRequestSchema`, `objectsRequestSchema`), `verifyCsrfOrigin`, `getOrCreateSessionId` (`next/headers`), `attachSessionCookie`, `parseJsonWithLimit`, `getApiErrorStatus`, `sanitizeDbError`. | Validation schemas -> `packages/contracts`; HTTP/CSRF/cookie/error helpers -> `apps/api/src/middleware/` & `apps/api/src/errors/` |
| Deployment Guard | `lib/database/deployment.ts` | `assertSupportedDeploymentTopology()` failing closed with HTTP 503 if `DATAGRIP_DEPLOYMENT_MODE` is not `single` / `single-instance`. | `apps/api/src/config/` |
| Host Policy (SSRF) | `lib/database/host-policy.ts` | `validateHostPolicy`, `resolveAndValidateHost`, `classifyIpAddress`, `isMetadataHostname`. Blocks cloud metadata endpoints (`169.254.169.254`, `100.100.100.200`, `fd00:ec2::254`, `metadata.google.internal`) and pins resolved IP/family to prevent DNS rebinding. | `apps/api/src/database/host-policy.ts` |
| Connection Manager | `lib/database/connection-manager.ts` | `globalThis.__datagripDbStore` holding `configs` (session-owned), `pgPools`, `mysqlPools`. `registerConnectionConfig`, `getConnectionConfig`, `removeConnectionConfig`, `getPgPool`, `getMysqlPool`, `closePoolsForDatabase`, `closePoolsForConnection`, `getAdapterForConfig`. | `apps/api/src/database/connection-manager.ts` |
| Execution Manager | `lib/database/execution-manager.ts` | `globalThis.__datagripExecStore` holding `activeQueries` and `transactions` (10-min idle auto-rollback timer). `executeManagedQuery`, `cancelActiveQuery`, `beginManagedTransaction`, `commitManagedTransaction`, `rollbackManagedTransaction`, `rollbackTransactionsForConnection`, `resolveQueryTimeoutMs`. | `apps/api/src/database/execution-manager.ts` |
| Query Pagination | `lib/database/query-pagination.ts` | `resolveQueryPage`, `wrapSqlForPagination`, `applyResultPagination`, SQL tokenizer (`analyzeSql`, `isWrappableSelect`). | `apps/api/src/database/query-pagination.ts` |
| Adapter Interface & Quoting | `lib/database/adapters/database-adapter.ts` | `DatabaseAdapter` interface, `ServerConnectionConfig`, `DatabaseObjectRef`, `CreateObjectInput`, `RenameObjectInput`, `DropObjectInput`, `ObjectProperties`, `BackendQueryResult`, `quotePgIdent`, `quoteMysqlIdent`. | Types -> `packages/contracts`; `DatabaseAdapter` & quoting helpers -> `apps/api/src/database/adapters/` |
| PostgreSQL Adapter | `lib/database/adapters/postgres-adapter.ts` | Full `DatabaseAdapter` implementation using `pg` (`Pool`), `pg_catalog` / `information_schema` introspection, DDL generation, and maintenance-DB drop guard. | `apps/api/src/database/adapters/postgres/` |
| MySQL / MariaDB Adapter | `lib/database/adapters/mysql-adapter.ts` | `DatabaseAdapter` implementation using `mysql2/promise` (`Pool`), supporting both `mysql` and `mariadb` engines. | `apps/api/src/database/adapters/mysql/` (shared with MariaDB adapter config/branching) |
| Row Mapping | `lib/database/adapters/row-mapping.ts` | `toCellValue`, `rowToRecord` (normalizes `bigint`, `Buffer`, `Uint8Array`, `Date`, JSON). | `apps/api/src/database/adapters/row-mapping.ts` |
| Grid Edit Builder | `app/api/db/grid-edit/route.ts` | Column validation, PK checks, `coerceCellValue`, `buildPgOperation`, `buildMysqlOperation`, transactional batch execution with `409` stale detection. | `apps/api/src/modules/grid/` (service + controller) |
| EXPLAIN Parser | `lib/database/explain-parser.ts` | `parseExplainRows()` for PostgreSQL/MySQL JSON plans. **Note**: Currently imported by `stores/editor-store.ts` (pure function, no DB drivers). | Keep pure parser in `packages/contracts` or `apps/web/lib/` (shared pure utility). |

---

## 3. Frontend / Backend Dependency Map

### Direct `fetch("/api/db/...")` Call Sites in Frontend

1. **`stores/connection-store.ts`**:
   - `POST /api/db/objects` (create/rename/drop/truncate objects)
   - `POST /api/db/connections` (`connect`, `disconnect`)
   - `DELETE /api/db/connections?id=...`
   - `POST /api/db/discover` (`databases`, `schemas`, `schemaObjects`, `columns`)
2. **`stores/editor-store.ts`**:
   - `POST /api/db/transaction` (`begin`, `commit`, `rollback`)
   - `POST /api/db/query` (editor query execution & paginated `loadResultPage`)
   - `POST /api/db/query/cancel` (`stopExecution`)
3. **`components/connections/connection-dialog.tsx`**:
   - `POST /api/db/connections` (`test` action)
4. **`components/database-explorer/database-selector-popover.tsx`**:
   - `POST /api/db/discover` (`databases` via TanStack `useQuery`)
5. **`components/database-explorer/dialogs/explorer-dialogs.tsx`**:
   - `POST /api/db/discover` (`properties` via TanStack `useQuery`)
6. **`components/database-explorer/context-menu/database-context-menu.tsx`**:
   - `POST /api/db/discover` (`ddl`)
7. **`components/database-explorer/dialogs/table-designer-dialog.tsx`**:
   - `POST /api/db/query` (executes generated `CREATE TABLE` DDL)
8. **`components/results/data-grid.tsx`**:
   - `POST /api/db/grid-edit` (applies staged grid inserts/updates/deletes)
9. **`components/database-explorer/dialogs/import-data-dialog.tsx`**:
   - `POST /api/db/grid-edit` (inserts imported CSV/JSON rows, up to 500)

### Type-Only Imports from `lib/database` in Frontend

- `stores/workspace-store.ts` -> `import type { DatabaseObjectRef } from "@/lib/database/adapters/database-adapter"`
- `stores/connection-store.ts` -> `import type { DatabaseInfo, SchemaInfo, SchemaObjectsInfo } from "@/lib/database/adapters/database-adapter"`
- `components/database-explorer/database-selector-popover.tsx` -> `import type { SchemaInfo } from "@/lib/database/adapters/database-adapter"`
- `components/database-explorer/dialogs/explorer-dialogs.tsx` -> `import type { ObjectProperties } from "@/lib/database/adapters/database-adapter"`
- `stores/editor-store.ts` -> `import { parseExplainRows } from "@/lib/database/explain-parser"` (runtime pure function)

All shared types (`DatabaseObjectRef`, `DatabaseInfo`, `SchemaInfo`, `SchemaObjectsInfo`, `ObjectProperties`, `BackendQueryResult`, `types/database.ts`) must move to `@datagrip/contracts` so `apps/web` has zero imports from backend modules.

### Frontend-Only Files (No Backend Dependencies)

- `app/layout.tsx`, `app/page.tsx`, `app/globals.css`
- `components/layout/*`, `components/settings/*`, `components/command-palette/*`, `components/tool-windows/*`, `components/sql-editor/*`, `components/results/explain-plan-view.tsx`, `components/results/results-panel.tsx`, `components/shared/*`, `components/ui/*`, `components/theme-*`, `components/query-provider.tsx`
- `stores/explorer-store.ts`, `stores/preferences-store.ts`
- `constants/*`, `lib/export.ts`, `lib/safe-storage.ts`, `lib/sql-formatter.ts`, `lib/utils.ts`

---

## 4. Database Adapter Dependency Map

- **`pg` (`^8.23.1`) + `@types/pg`**:
  - Used by `lib/database/connection-manager.ts` (`Pool`, `types`), `lib/database/execution-manager.ts` (`PoolClient`), `lib/database/adapters/postgres-adapter.ts`, and `app/api/db/grid-edit/route.ts`.
- **`mysql2` (`^3.27.0`)**:
  - Used by `lib/database/connection-manager.ts` (`mysql.createPool`), `lib/database/execution-manager.ts` (`PoolConnection`), `lib/database/adapters/mysql-adapter.ts`, and `app/api/db/grid-edit/route.ts`.
- **PostgreSQL (`PostgresAdapter`)**:
  - Uses `getPgPool(config, database)` and `closePoolsForDatabase(config.id, database)`.
  - Uses `quotePgIdent`, `rowToRecord`, `ServerConnectionConfig`, `DatabaseAdapter`.
- **MySQL & MariaDB (`MysqlAdapter`)**:
  - Both `engine === "mysql"` and `engine === "mariadb"` share `MysqlAdapter` and `getMysqlPool(config, database)`.
  - Engine-specific branching exists in `execution-manager.ts` (`max_execution_time` ms for MySQL vs `max_statement_time` seconds for MariaDB) and `grid-edit` (`CAST(? AS JSON)` for MySQL JSON columns).
- **Unimplemented UI Engines (`sqlite`, `mssql`, `mongodb`)**:
  - `getAdapterForConfig()` throws `"Backend adapter for engine \"<engine>\" is not configured yet."`. `ConnectionDialog` falls back to local-only metadata.

---

## 5. Session and Connection Lifecycle Analysis

1. **Current Session Mechanism**:
   - Anonymous `datagrip_session` cookie (`httpOnly: true`, `sameSite: "strict"`, `secure` on HTTPS/prod), validated against `/^[A-Za-z0-9._-]{16,128}$/`.
   - Generated via `crypto.randomUUID()` on first request if missing.
   - All `configs`, `activeQueries`, and `transactions` are keyed/checked against `sessionId`.
2. **Phase 10 Target Upgrade**:
   - Introduce real user authentication (`/api/v1/auth/*`: register, login, logout, me) with secure `httpOnly` session cookies, password hashing (`Bun.password.hash` / Argon2id or bcrypt), and user-owned connections (`userId` + `sessionId` ownership).
   - Because `apps/web` (e.g. `app.datagrip.yourdomain.com`) and `apps/api` (e.g. `api.datagrip.yourdomain.com`) will be on separate subdomains/origins, CORS must allow exact-origin credentials (`Access-Control-Allow-Credentials: true`), and cookies must support cross-subdomain (`SameSite=Lax` or `None; Secure` depending on domain topology) while preserving strict CSRF `Origin` + `Sec-Fetch-Site` validation.
3. **Connection & Pool Lifecycle**:
   - Pools are cached in-memory in `ConnectionManager` by `${connectionId}::${database}` (or `__root__` for MySQL).
   - Passwords are never persisted to browser `localStorage` (`connection-store.ts` strips `password` and redacts `connectionUrl` passwords; sets `requiresPassword: true` on reload).
   - On `disconnect` or `DELETE`, active transactions for that connection are rolled back and pools are closed.
   - Single-instance topology (`DATAGRIP_DEPLOYMENT_MODE=single-instance`) remains mandatory because live `pg.Pool`, `mysql2.Pool`, `PoolClient`, `PoolConnection`, and `activeQueries` cannot be serialized into Redis.

---

## 6. Existing API Request / Response Contracts

- **Envelope**:
  - Success: `{ ok: true, ...payload }`
  - Error: `{ ok: false, error: string }` with HTTP status `400` (validation/query error), `403` (unauthorized session/ownership), `404` (inactive connection / missing table / unknown tx), `409` (grid-edit stale row), `503` (unsupported deployment topology).
- **Specific Payloads**:
  - `POST /api/db/connections`: `{ action: "test" | "connect" | "disconnect", config }` -> `{ ok: true, version?, latencyMs?, initialDatabase? }`
  - `DELETE /api/db/connections?id=...` -> `{ ok: true }`
  - `POST /api/db/discover`: `{ connectionId, action, database?, schema?, table?, includeTemplates?, object? }` -> `{ ok: true, databases | schemas | objects | details | properties | ddl }`
  - `POST /api/db/objects`: `{ connectionId, operation: "create" | "rename" | "drop" | "truncate", ... }` -> `{ ok: true }`
  - `POST /api/db/query`: `{ connectionId, database, schema?, sql, executionId?, transactionId?, timeoutMs?, limit?, offset? }` -> `{ ok: true, result: BackendQueryResult }`
  - `POST /api/db/query/cancel`: `{ executionId }` -> `{ ok: boolean, message: string }`
  - `POST /api/db/transaction`: `{ action: "begin" | "commit" | "rollback", ... }` -> `{ ok: true, transactionId?, status? }`
  - `POST /api/db/grid-edit`: `{ connectionId, database, schema, table, operations }` -> `{ ok: true, appliedCount, affectedRows, results }`

---

## 7. Existing Test Coverage & Baseline Status

Baseline checks executed on 2026-12-25 prior to any code changes:

| Suite / Command | Scope | Current Status | Notes |
| --- | --- | --- | --- |
| `bun run lint` (`biome check .`) | 95 files | **PASS** | 0 errors |
| `bun run typecheck` (`tsc --noEmit`) | Full repo | **PASS** | 0 errors |
| `bun run test:unit` (`vitest run tests/database-ide.test.ts`) | 27 unit tests (quoting, Zod, CSRF, SSRF, pagination, EXPLAIN parser, stores, serverless config) | **PASS** (27/27) | Runs in jsdom without Docker |
| `bun run test:integration` (`tests/integration/db-integration.test.ts`, `tests/integration/database-hardening.test.ts`) | Real PostgreSQL 18, MySQL 8.4, MariaDB 11 integration & hardening tests | **BLOCKED** (Docker daemon not running locally) | Requires `docker-compose.test.yml` services on `:54329`, `:33069`, `:33079` |
| `bun run test:e2e` (`tests/e2e/*.spec.ts`) | 6 Playwright specs (`datagrip`, `database-workflows`, `database-api`, `cross-browser`, `accessibility`, `responsive`) | **NOT RUN** | Requires production build + running Docker DBs |

---

## 8. Risks of Moving Existing Files

1. **Cross-Origin Cookies & CSRF Between `apps/web` and `apps/api`**:
   - Currently `fetch("/api/db/...")` is same-origin, so `SameSite=Strict` cookies and `Origin === Host` CSRF checks work seamlessly. Separating into `apps/web` and `apps/api` introduces cross-origin requests in local dev (`localhost:3000` -> `localhost:4000`) and production (`app.domain` -> `api.domain`), requiring explicit `ALLOWED_ORIGINS` CORS configuration, `credentials: "include"`, and updated CSRF origin verification.
2. **Breaking Existing Unit & Integration Tests During Move**:
   - `tests/database-ide.test.ts` imports directly from `@/lib/database/*` and `@/stores/*`. Moving backend code to `apps/api` and contracts to `packages/contracts` requires splitting unit tests cleanly between `packages/contracts`, `apps/api`, and `apps/web` without losing any of the 27 test cases.
3. **Vite / Next.js / Bun Workspace Resolution**:
   - `apps/web` uses Next.js 16 + Tailwind v4 + Biome + Vitest, while `apps/api` uses Bun + Hono. Workspace `tsconfig.json` paths and `package.json` exports in `packages/contracts` must resolve cleanly in Next.js bundler, Bun runtime, `tsc --noEmit`, and Vitest.
4. **Accidental Retention of `pg` / `mysql2` in `apps/web`**:
   - `stores/editor-store.ts` and `stores/connection-store.ts` must only import types and pure utilities from `@datagrip/contracts` and `apps/web/lib/api/*`, never `apps/api` or DB drivers.
5. **E2E & CI Breakage**:
   - `playwright.config.ts` currently starts only Next.js (`bun run start -- -p 3000`). After separation, E2E must start **both** `apps/api` and `apps/web` (with `NEXT_PUBLIC_API_URL` pointing to `apps/api`), and `tests/e2e/database-api.spec.ts` must target the Hono API.

---

## 9. Proposed Migration Sequence

| Phase | Description | Exit Criteria |
| --- | --- | --- |
| **Phase 0** | Mandatory Initial Audit (`docs/migration/phase-10-audit.md`) | Audit complete; no code modified yet. |
| **Phase 1** | Monorepo Restructuring: Create `apps/web`, `apps/api`, `packages/contracts`, `packages/config`, root `package.json` workspaces, single `bun.lock`. Move Next.js app into `apps/web` and verify `apps/web` builds/lints/typechecks. | `bun install`, `apps/web` typecheck, lint, unit tests pass. |
| **Phase 2** | Shared Contracts (`packages/contracts`): Extract Zod schemas, API request/response types, DB metadata types, and pure `explain-parser.ts`. Update `apps/web` imports. | `packages/contracts` typechecks; `apps/web` imports contracts cleanly. |
| **Phase 3** | Hono Bootstrap & Database Engine Migration (`apps/api`): Set up Hono + Bun MVC structure (`routes`, `controllers`, `services`, `repositories`, `middleware`, `validators`, `database/`). Migrate `connection-manager`, `execution-manager`, `host-policy`, `query-pagination`, `PostgresAdapter`, `MysqlAdapter`. | `apps/api` boots, `/health` and `/health/ready` respond, `tsc` passes. |
| **Phase 4** | API Migration & Auth (`apps/api`): Implement `/api/v1/auth/*`, `/api/v1/connections/*`, `/api/v1/discover/*`, `/api/v1/queries/*`, `/api/v1/transactions/*`, `/api/v1/objects/*`, `/api/v1/grid/*`, OpenAPI spec, CORS, CSRF, rate limiting, audit logging. | `apps/api` unit & integration tests pass. |
| **Phase 5** | Frontend Integration (`apps/web`): Create `apps/web/lib/api/*` (`client.ts`, `connection.api.ts`, `query.api.ts`, `transaction.api.ts`, `schema.api.ts`, `object.api.ts`), add auth UI/session support, switch all stores/components to the centralized API client. | `apps/web` communicates with `apps/api`; unit tests pass. |
| **Phase 6** | Next.js Backend Removal (`apps/web`): Delete `apps/web/app/api/*`, `apps/web/lib/database/*` backend files, and `pg`/`mysql2` dependencies from `apps/web/package.json`. | Zero DB drivers or backend routes in `apps/web`; `apps/web` build succeeds. |
| **Phase 7** | Docker & Deployment: Add `apps/api/Dockerfile`, `apps/api/.dockerignore`, `docker-compose.production.yml`, and deployment docs (`vercel.md`, `linux-api.md`, `docker.md`, `cloudflare-tunnel.md`). | Docker image builds cleanly; health checks & non-root user verified. |
| **Phase 8** | CI/CD, Documentation & Final Validation: Update `.github/workflows/ci.yml`, `playwright.config.ts`, `docs/architecture/*`, `docs/migration/phase-10-report.md`, `README.md`. Run full verification suite. | All runnable checks pass; honest final report delivered. |
