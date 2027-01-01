# Phase 10 — Phase 4 Report: Secure API Migration & Authentication

**Date**: 2026-12-25  
**Repository**: `farhan-nahid/datagrip`  
**Branch**: `staging`  
**Scope**: Phase 3.2 security corrections + Phase 4 secure API migration, authentication, session ownership, security middleware, frontend integration, and verification.

---

## 1. Architecture Changes

The Hono API (`apps/api`) now implements the full MVC-oriented backend surface (`routes → controllers → services → database/`) using `@datagrip/contracts` for request/response validation:

- **Routes (`apps/api/src/routes/`)**: `auth.routes.ts`, `connections.routes.ts`, `discover.routes.ts`, `query.routes.ts`, `transaction.routes.ts`, `objects.routes.ts`, `grid-edit.routes.ts`.
- **Controllers (`apps/api/src/controllers/`)**: Request parsing with 2 MB body limit, Zod validation via `@datagrip/contracts`, and HTTP response mapping.
- **Services (`apps/api/src/services/`)**: `session.service.ts`, `connections.service.ts`, `discover.service.ts`, `query.service.ts`, `transaction.service.ts`, `objects.service.ts`, `grid-edit.service.ts`.
- **Middleware (`apps/api/src/middleware/`)**: `auth.middleware.ts`, `security.middleware.ts`, `rate-limit.middleware.ts`, `error.middleware.ts`, `cors.middleware.ts`, `logger.middleware.ts`, `request-id.middleware.ts`.

---

## 2. Phase 3.2 Security Corrections

Resolved the outstanding DNS pinning bypass in [`apps/api/src/database/connection-manager.ts`](../../apps/api/src/database/connection-manager.ts):

- **`assertConfigHostPolicy()`**: Now distinguishes IP literals (`net.isIP() !== 0`) from hostnames. Any hostname-based `ServerConnectionConfig` **without** a valid, pre-resolved IP literal in `config.resolvedAddress` is rejected immediately on `registerConnectionConfig()`, `getPgPool()`, `getMysqlPool()`, and `getAdapterForConfig()`.
- **No Unvalidated Fallback**: `getPgPool()` and `getMysqlPool()` connect exclusively to the validated IP (`config.resolvedAddress` for hostnames, or the validated IP literal) and never fall back to an unvalidated hostname.
- **TLS `servername` Preservation**: `net.isIP(normalizedHost) === 0` accurately identifies hostnames and preserves `ssl.servername = config.host` when `sslMode !== "disable"`.
- **`prepareValidatedConnectionConfig()`**: Populates both `resolvedAddress` and `resolvedFamily` from `resolveAndValidateHost()`, which validates every DNS record returned by `dns.lookup(..., { all: true, verbatim: true })`.

---

## 3. Authentication Design

Implemented server-side session management in [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts) and [`apps/api/src/middleware/auth.middleware.ts`](../../apps/api/src/middleware/auth.middleware.ts):

- **Opaque Server-Generated Tokens**: 256-bit `crypto.randomBytes(32).toString("base64url")` tokens stored in `globalThis.__datagripApiSessionStore`.
- **Session Fixation Prevention**: Client-supplied cookies not present in the server-side store are rejected with `401 Unauthorized`; `POST /api/auth/session` rotates any prior token.
- **Expiration & Revocation**: Sessions carry `expiresAt` (default 24h, configurable via `DATAGRIP_SESSION_TTL_MS`) and `revoked` state. Expired or revoked sessions trigger `cleanupSessionResources()` to roll back transactions and close/remove owned connections.
- **Cookie Security**: `datagrip_session` is set with `HttpOnly`, `SameSite=Strict`, `Path=/`, and `Secure` on HTTPS requests.

---

## 4. Session Ownership Model

- `getConnectionConfig(id, sessionId)` and `removeConnectionConfig(id, sessionId)` in `connection-manager.ts` now **require** a non-empty `sessionId` and throw `Unauthorized` if missing or mismatched.
- `registerConnectionConfig(config, sessionId)` rejects cross-session overwrites of an existing `config.id`.
- Internal administrative cleanup (`removeConnectionsForSessionInternal`, `rollbackTransactionsForSessionInternal`, `closeAllPools`, `cleanupAllManagedState`) is explicitly separated from user-facing operations.
- Query cancellation (`cancelActiveQuery`) and transaction operations (`beginManagedTransaction`, `commitManagedTransaction`, `rollbackManagedTransaction`, `getManagedTransactionStatus`) enforce `tx.sessionId === sessionId`.

---

## 5. Migrated API Endpoints

| Feature | Original Next.js API | New Hono API | Tests | Status |
| --- | --- | --- | --- | --- |
| Session Auth | Cookie helper in `api-security.ts` | `GET/POST/DELETE /api/auth/session` | `security-and-auth.test.ts`, `api-http.integration.test.ts` | Migrated & Tested |
| Connections | `POST/DELETE /api/db/connections` | `GET/POST/DELETE /api/db/connections`, `GET/PUT/PATCH/DELETE /api/db/connections/:id` | `security-and-auth.test.ts`, `api-http.integration.test.ts` | Migrated & Tested |
| Database Discovery | `POST /api/db/discover` | `POST /api/db/discover` | `api-http.integration.test.ts` | Migrated & Tested |
| Query Execution | `POST /api/db/query` | `POST /api/db/query` | `api-http.integration.test.ts` | Migrated & Tested |
| Query Cancellation | `POST /api/db/query/cancel` | `POST /api/db/query/cancel` | `security-and-auth.test.ts`, `db-engine.integration.test.ts` | Migrated & Tested |
| Transactions | `POST /api/db/transaction` | `POST /api/db/transaction`, `GET /api/db/transaction/:id` | `security-and-auth.test.ts`, `api-http.integration.test.ts` | Migrated & Tested |
| Database Objects | `POST /api/db/objects` | `POST /api/db/objects` | `api-http.integration.test.ts` | Migrated & Tested |
| Grid Editing | `POST /api/db/grid-edit` | `POST /api/db/grid-edit` | `api-http.integration.test.ts` | Migrated & Tested |

---

## 6. Frontend Integration Changes

- Added centralized API client [`apps/web/lib/api/client.ts`](../../apps/web/lib/api/client.ts) (`apiRequest`, `ensureApiSession`, `parseApiResponse`, `ApiClientError`, `getApiBaseUrl`, `buildApiUrl`).
- Migrated all `fetch("/api/db/...")` calls in `stores/connection-store.ts`, `stores/editor-store.ts`, `connection-dialog.tsx`, `data-grid.tsx`, `database-selector-popover.tsx`, `database-context-menu.tsx`, `explorer-dialogs.tsx`, `import-data-dialog.tsx`, and `table-designer-dialog.tsx` to `apiRequest()` with `credentials: "include"`.
- Preserved relative `/api/db/*` fallback when `NEXT_PUBLIC_API_URL` is unset so existing Next.js routes and E2E tests remain functional during incremental rollout.

---

## 7. Database Engine Compatibility

All migrated endpoints were verified against live Docker instances of **PostgreSQL 18**, **MySQL 8.4**, and **MariaDB 11**, preserving engine-specific quoting (`quotePgIdent` / `quoteMysqlIdent`), placeholder syntax (`$1` / `?` / `CAST(? AS JSON)`), timeout variables (`statement_timeout` / `max_execution_time` / `max_statement_time`), and transaction isolation.

---

## 8. Security Controls

- **Mandatory DNS Pinning & SSRF Blocking**: Cloud metadata endpoints always blocked; private/loopback/link-local/multicast/reserved ranges blocked when `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true`; DNS rebinding prevented by IP pinning.
- **CSRF Protection**: `csrfProtectionMiddleware()` validates `Origin`, `Host`, and `Sec-Fetch-Site` on state-changing requests (`403` on violation).
- **Rate Limiting**: `rateLimitMiddleware()` enforces per-session (or per-IP when unauthenticated) sliding/fixed-window limits per operation bucket with `429` + `Retry-After`.
- **Body Size & Headers**: 2 MB body limit (`413 Payload Too Large`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store`.
- **Secret Redaction**: Passwords and `connectionUrl` are stripped from connection responses and redacted in error/log output.

---

## 9. Tests Executed and Actual Results

| Check | Command | Status | Details |
| --- | --- | --- | --- |
| Linter & formatter | `bun run lint` | **PASS** | 168 files checked, 0 errors |
| Typecheck | `bun run typecheck` | **PASS** | `@datagrip/contracts`, `@datagrip/api`, `@datagrip/web` passed |
| Web unit tests | `bun run test:unit` | **PASS** | 44/44 passed (`database-ide.test.ts`: 27, `contracts.test.ts`: 14, `api-client.test.ts`: 3) |
| API unit & security tests | `bun --filter @datagrip/api test` | **PASS** | 44/44 passed across 6 files (including `security-and-auth.test.ts` and `host-policy.test.ts`) |
| Web production build | `bun run build:web` | **PASS** | Next.js 16.5.1 Turbopack build succeeded |
| API production build | `bun run build:api` | **PASS** | `bun build` bundled 364 modules (`dist/index.js`, 1.98 MB) |
| API DB integration tests | `bun --filter @datagrip/api test:integration` | **PASS** | 6/6 passed against live PostgreSQL 18, MySQL 8.4, and MariaDB 11 |
| Web DB integration tests | `bun run test:integration` | **PASS** | 32/32 passed against live PostgreSQL 18, MySQL 8.4, and MariaDB 11 |
| Dependency audit | `bun run audit` | **PASS** | 0 vulnerabilities found (510 packages) |
| Playwright E2E (Chromium & Firefox) | `bun run test:e2e -- --project=chromium --project=firefox` | **PASS** | 38/38 passed |
| Playwright E2E (WebKit) | `bun run test:e2e -- --project=webkit` | **NOT RUN** | Local Linux host lacks `libavif16` and `libmanette-0.2-0` (covered in CI via `--with-deps`) |
| API Docker build & runtime | `docker build -f apps/api/Dockerfile -t datagrip-api:phase4 .` + `docker run` | **PASS** | Container started; `GET /health` → `200`, `GET /health/ready` → `200` |

---

## 10. CI Results

`.github/workflows/ci.yml` already executes `bun run lint`, `bun run typecheck`, `bun run test:unit`, `bun --filter @datagrip/api test`, `bun run build:web`, `bun run build:api`, `bun run test:integration`, `bun --filter @datagrip/api test:integration`, `bun run audit`, and `bun run test:e2e`. All new API unit/security tests and HTTP integration tests are automatically picked up by the existing CI scripts.

---

## 11. Remaining Issues & 12. Known Limitations

- **Next.js `/api/db/*` Routes Retained**: Intentionally kept in `apps/web/app/api/db/*` for controlled rollout until a subsequent phase removes them.
- **Single-Instance In-Memory State**: Sessions, connection configs, pools, and rate limits remain in-memory (`single-instance` deployment mode).
- **WebKit E2E Local Environment**: WebKit Playwright tests require OS libraries installed in CI (`--with-deps`).

---

## 13. Files Created, Modified, and Removed

- **Created**:
  - `apps/api/src/services/session.service.ts`, `connections.service.ts`, `discover.service.ts`, `query.service.ts`, `transaction.service.ts`, `objects.service.ts`, `grid-edit.service.ts`
  - `apps/api/src/controllers/auth.controller.ts`, `connections.controller.ts`, `discover.controller.ts`, `query.controller.ts`, `transaction.controller.ts`, `objects.controller.ts`, `grid-edit.controller.ts`
  - `apps/api/src/routes/auth.routes.ts`, `connections.routes.ts`, `discover.routes.ts`, `query.routes.ts`, `transaction.routes.ts`, `objects.routes.ts`, `grid-edit.routes.ts`
  - `apps/api/src/middleware/auth.middleware.ts`, `security.middleware.ts`, `rate-limit.middleware.ts`
  - `apps/api/tests/security-and-auth.test.ts`, `apps/api/tests/integration/api-http.integration.test.ts`
  - `apps/web/lib/api/client.ts`, `apps/web/tests/api-client.test.ts`
  - `docs/migration/phase-10-phase-4-report.md`
- **Modified**:
  - `apps/api/src/app.ts`, `apps/api/src/types.ts`, `apps/api/src/middleware/error.middleware.ts`
  - `apps/api/src/database/connection-manager.ts`, `apps/api/src/database/execution-manager.ts`, `apps/api/src/database/index.ts`
  - `apps/api/package.json`, `apps/api/tests/host-policy.test.ts`
  - `apps/web/package.json`, `apps/web/stores/connection-store.ts`, `apps/web/stores/editor-store.ts`
  - `apps/web/components/connections/connection-dialog.tsx`, `apps/web/components/results/data-grid.tsx`, `apps/web/components/database-explorer/database-selector-popover.tsx`, `apps/web/components/database-explorer/context-menu/database-context-menu.tsx`, `apps/web/components/database-explorer/dialogs/explorer-dialogs.tsx`, `apps/web/components/database-explorer/dialogs/import-data-dialog.tsx`, `apps/web/components/database-explorer/dialogs/table-designer-dialog.tsx`
- **Removed**: None.
