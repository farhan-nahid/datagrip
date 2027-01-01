# Phase 10 — Phase 5 Report: Standalone API Deployment & Frontend Cutover

**Date**: 2026-12-25  
**Repository**: `farhan-nahid/datagrip`  
**Branch**: `staging`  
**Scope**: Standalone API configuration, Redis distributed sessions/rate-limiting, non-root Docker & Compose deployment, frontend cutover, Next.js `/api/db/*` removal, CI/CD, and end-to-end verification.

---

## 1. Initial Architecture Audit

- Inspected `staging` (`46dff18`): Hono API (`apps/api`) had all `/api/auth/*` and `/api/db/*` routes, while `apps/web` still retained `apps/web/app/api/db/*` fallback routes, `playwright.config.ts` only booted Next.js, and `session.service.ts` / `rate-limit.middleware.ts` used process-local `globalThis` maps.
- Verified `apps/web/stores/editor-store.ts` only depended on `apps/web/lib/database/explain-parser.ts` (client-side SQL explain tree parser).

---

## 2. Deployment Architecture

- **Frontend (`@datagrip/web`)**: Next.js 16 static/SSR UI communicating with the standalone Hono API via [`apps/web/lib/api/client.ts`](../../apps/web/lib/api/client.ts) (`NEXT_PUBLIC_API_URL`).
- **Backend (`@datagrip/api`)**: Standalone Bun + Hono server running on `HOST:PORT` (default `0.0.0.0:4000` in Docker, `127.0.0.1:4000` locally).
- **Shared State (`redis:7-alpine`)**: Internal-only Redis instance storing hashed session records and distributed rate-limit counters.
- **Optional Reverse Proxy (`deploy/nginx.conf`)**: Same-origin Nginx proxy routing `/api/*` and `/health` to `api:4000` and `/` to `web:3000`.

---

## 3. Redis Session Design

Implemented `RedisSessionStore` alongside `InMemorySessionStore` (dev/test only) in [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts) backed by [`apps/api/src/services/redis.service.ts`](../../apps/api/src/services/redis.service.ts):

- **Token Hashing**: Raw 256-bit tokens are sent in `HttpOnly` cookies; Redis stores only `datagrip:sess:<sha256(token)>` with `PX` TTL.
- **Rotation & Revocation**: `rotate()` revokes the previous token and writes a `datagrip:sess:revoked:<sha256>` tombstone so rotated/revoked tokens cannot be reused across replicas.
- **Fail-Closed Production**: When `NODE_ENV=production`, `DATAGRIP_DEPLOYMENT_MODE=distributed|multi-instance`, or `REDIS_URL` is set, the API never falls back to in-memory sessions; Redis unavailability returns `503`.
- **Process-Local Database Pools**: Live `pg`/`mysql2` pools and active transactions remain process-local. After an API restart or replica failover, the user's Redis session remains valid, and `getConnectionConfig()` returns `404` (`Connection is not active on server. Please reconnect.`) so the client cleanly re-registers the connection on the new instance.

---

## 4. Environment Variables

Documented in [`.env.example`](../../.env.example) and validated by [`apps/api/src/config/env.ts`](../../apps/api/src/config/env.ts):

- **Required in Production**: `NODE_ENV=production`, `REDIS_URL`, `DATAGRIP_CORS_ORIGINS` (no `*` allowed), `NEXT_PUBLIC_API_URL`.
- **Optional / Configurable**: `HOST`, `PORT`, `DATAGRIP_DEPLOYMENT_MODE` (`single-instance` | `distributed`), `DATAGRIP_SESSION_TTL_MS`, `DATAGRIP_TRUST_PROXY`, `DATAGRIP_TRUSTED_PROXIES`, `DATAGRIP_COOKIE_DOMAIN`, `DATAGRIP_COOKIE_SAME_SITE`, `DATAGRIP_POOL_MAX`, `DATAGRIP_QUERY_RESULT_LIMIT`, `DATAGRIP_QUERY_RESULT_LIMIT_MAX`, `DATAGRIP_BLOCK_PRIVATE_NETWORKS`, `LOG_LEVEL`.

---

## 5. Docker Architecture

- [`apps/api/Dockerfile`](../../apps/api/Dockerfile): Multi-stage build (`oven/bun:1-alpine`), production-only dependencies, non-root `datagrip` user, `STOPSIGNAL SIGTERM`, `/health` `HEALTHCHECK`.
- [`apps/web/Dockerfile`](../../apps/web/Dockerfile): Multi-stage Next.js build accepting `NEXT_PUBLIC_API_URL`, running as non-root `datagrip`.
- [`docker-compose.yml`](../../docker-compose.yml): Defines `redis` (no public ports), `api` (`service_healthy` on `redis`), `web` (`service_healthy` on `api`), and optional `proxy` profile (`deploy/nginx.conf`).

---

## 6. Frontend Cutover Details

- [`apps/web/lib/api/client.ts`](../../apps/web/lib/api/client.ts) enforces `NEXT_PUBLIC_API_URL` in production, attaches `X-Request-Id` and `credentials: "include"`, deduplicates concurrent `ensureApiSession()` calls, and caps `401` session re-establishment retries at 1 per request.
- [`apps/web/playwright.config.ts`](../../apps/web/playwright.config.ts) now boots both the standalone Hono API (`127.0.0.1:4000`) and Next.js frontend (`127.0.0.1:3000` / `E2E_WEB_PORT`).

---

## 7. CORS & Cookie Configuration

- Explicit origin allowlist in `DATAGRIP_CORS_ORIGINS` (wildcard `*` rejected at startup).
- `x-forwarded-proto` and `x-forwarded-for` are only trusted when `DATAGRIP_TRUST_PROXY=true`.
- `datagrip_session` supports `DATAGRIP_COOKIE_DOMAIN` and `DATAGRIP_COOKIE_SAME_SITE` (`Strict` | `Lax` | `None` with `Secure`).

---

## 8. Health Checks & Observability

- `GET /health`: Process liveness (`200`).
- `GET /health/ready`: Validates environment, deployment topology, `pg`/`mysql2` drivers, `@datagrip/contracts`, and Redis `PING` (`200` when ready, `503` otherwise) without exposing secrets.
- `apps/api/src/index.ts` handles `SIGINT`/`SIGTERM`, closes HTTP server, rolls back active transactions, closes all DB pools, and quits Redis cleanly.

---

## 9. Removed Next.js API Routes

Removed all 7 obsolete Next.js database API routes after verifying standalone API E2E cutover:

- `apps/web/app/api/db/connections/route.ts`
- `apps/web/app/api/db/discover/route.ts`
- `apps/web/app/api/db/query/route.ts`
- `apps/web/app/api/db/query/cancel/route.ts`
- `apps/web/app/api/db/transaction/route.ts`
- `apps/web/app/api/db/objects/route.ts`
- `apps/web/app/api/db/grid-edit/route.ts`

---

## 10. Tests Executed & Actual Results

| Check | Command | Status | Details |
| --- | --- | --- | --- |
| Linter & formatter | `bun run lint` | **PASS** | 162 files checked, 0 errors |
| Typecheck | `bun run typecheck` | **PASS** | `@datagrip/contracts`, `@datagrip/api`, `@datagrip/web` |
| Web unit tests | `bun run test:unit` | **PASS** | 46/46 passed (`database-ide.test.ts`: 27, `contracts.test.ts`: 14, `api-client.test.ts`: 5) |
| API unit & security tests | `bun --filter @datagrip/api test` | **PASS** | 45/45 passed across 6 files (including `RedisSessionStore` & production env tests) |
| Web production build | `NEXT_PUBLIC_API_URL=http://127.0.0.1:4000 bun run build:web` | **PASS** | Static `/` + `/_not-found` only (0 `/api/db/*` routes) |
| API production build | `bun run build:api` | **PASS** | Bundled 434 modules (`dist/index.js`, 2.43 MB) |
| API DB & Redis integration | `REDIS_URL=redis://127.0.0.1:16379 DATAGRIP_DEPLOYMENT_MODE=distributed bun --filter @datagrip/api test:integration` | **PASS** | 7/7 passed (PostgreSQL 18, MySQL 8.4, MariaDB 11, Redis 7 multi-replica) |
| Docker non-root & Redis smoke | `docker build -f apps/api/Dockerfile -t datagrip-api:phase5 .` + `id -u` + Redis + `/health/ready` | **PASS** | Non-root UID verified; `/health` → `200`, `/health/ready` → `200` |
| Playwright E2E (Chromium & Firefox) | `E2E_WEB_PORT=3100 bun run test:e2e -- --project=chromium --project=firefox` | **PASS** | 38/38 passed against standalone Hono API |
| Playwright E2E (WebKit) | `bun run test:e2e -- --project=webkit` | **NOT RUN** | Local Linux host lacks WebKit OS libs (`libavif16`, `libmanette-0.2-0`); CI runs `--with-deps` |

---

## 11. CI Workflow Results

Updated [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml):
- Enforces `NEXT_PUBLIC_API_URL` in `build` job.
- Added `docker-smoke` job (non-root UID check + Redis + API container `/health/ready` smoke test).
- Added `redis:7-alpine` service container to `integration` job.

---

## 12. Remaining Limitations

- **WebKit Local Host**: WebKit Playwright tests require OS libraries installed in CI (`--with-deps`).
- **Process-Local DB Pools**: Active database connections and in-flight transactions are bound to the handling API replica; sticky sessions or client reconnect handles failover.

---

## 13. Production Deployment Instructions

1. Configure `.env` from `.env.example` with `NODE_ENV=production`, `REDIS_URL`, `DATAGRIP_CORS_ORIGINS`, `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true`, and `NEXT_PUBLIC_API_URL`.
2. Run `docker compose up -d --build` (or `docker compose --profile proxy up -d --build` for Nginx reverse proxy).
3. Monitor `GET /health` and `GET /health/ready`.

---

## 14. Rollback Procedure

1. Checkout the previous `staging` commit (`46dff18`, which still contains `apps/web/app/api/db/*`).
2. Rebuild `apps/web` without `NEXT_PUBLIC_API_URL` and restart the monolithic Next.js server (`bun run build:web && bun run start`).
