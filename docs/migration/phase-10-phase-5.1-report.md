# Phase 10 — Phase 5.1 Report: Production Hardening & Deployment Acceptance

**Date**: 2026-12-25  
**Repository**: `farhan-nahid/datagrip`  
**Branch**: `staging`  
**Previous Phase**: Phase 10 Phase 5 — Standalone API Deployment & Frontend Cutover  

---

## 1. Initial Findings

Auditing the Phase 5 implementation on `staging` surfaced the following production-readiness gaps:

1. **Unverified Proxy Trust (`rate-limit.middleware.ts`, `security.middleware.ts`, `auth.middleware.ts`, `deploy/nginx.conf`)**:
   - `DATAGRIP_TRUST_PROXY=true` trusted `X-Forwarded-For`, `X-Real-IP`, and `X-Forwarded-Proto` from *any* caller without verifying the immediate peer IP against `DATAGRIP_TRUSTED_PROXIES`.
   - `deploy/nginx.conf` used `$proxy_add_x_forwarded_for`, allowing client-supplied `X-Forwarded-For` headers to remain in the chain.
2. **Non-Atomic Redis Rate Limiting (`rate-limit.middleware.ts`)**:
   - Separate `incr()` and `pexpire()` calls created a race window where a crash or pre-existing key without TTL (`PTTL == -1`) could leave rate-limit counters without expiry.
3. **Cross-Replica Local Resource Leakage (`session.service.ts`, `connection-manager.ts`, `execution-manager.ts`)**:
   - Revoking or expiring a session on Replica B deleted the Redis session and wrote a tombstone, but Replica A's process-local connection configs, pools, and active transactions were not notified to clean up.
4. **Unsafe Frontend API URL Fallback (`apps/web/Dockerfile`, `docker-compose.yml`, `.env.example`, `apps/web/lib/api/client.ts`)**:
   - `apps/web/Dockerfile` and `docker-compose.yml` defaulted `NEXT_PUBLIC_API_URL` to `http://127.0.0.1:4000`, which breaks in browser-based production deployments and masked missing config.
   - Same-origin Nginx `/api/` proxy mode was not cleanly handled by `getApiBaseUrl()` when `/` or `same-origin` was configured.
5. **Disabled Redis Persistence & Bounded Reconnect (`docker-compose.yml`, `redis.service.ts`)**:
   - `docker-compose.yml` ran Redis with `--save "" --appendonly no` and no volume, wiping all active sessions and revocation tombstones on restart.
   - `createRedisClient()` stopped reconnecting after 5 attempts (`if (times > 5) return null;`), which would leave an API replica permanently `503` after a Redis restart longer than ~6 seconds.

---

## 2. Security Issues Fixed

- **Trusted-Proxy Validation (`apps/api/src/utils/proxy-trust.ts`)**:
  - Immediate peer IP is extracted via `Bun.serve` `server.requestIP(req)` and passed as `c.env.remoteAddress`.
  - Forwarded headers (`X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Proto`) are honored **only** when `DATAGRIP_TRUST_PROXY=true` AND `remoteAddress` matches `DATAGRIP_TRUSTED_PROXIES` (supporting IPv4, IPv6, CIDR ranges, and `::ffff:` IPv4-mapped addresses).
  - `X-Forwarded-For` is parsed right-to-left, skipping trusted proxy hops and rejecting the entire header if any segment is malformed (ports, zone IDs, hostnames, CRLF).
  - `deploy/nginx.conf` now sets `X-Forwarded-For $remote_addr` and `X-Real-IP $remote_addr` on `/api/`, `/health`, and `/` so client-supplied headers cannot override the real client IP.
- **Atomic Redis Rate Limiting (`apps/api/src/services/redis.service.ts`, `rate-limit.middleware.ts`)**:
  - Replaced separate `INCR`/`PEXPIRE` with an atomic Redis Lua `EVAL` script (`INCR` + `PTTL` check + `PEXPIRE` when `count == 1 or ttl < 0`).
  - Every rate-limit counter is guaranteed a bounded TTL, including pre-existing keys missing TTL.
- **No Raw Tokens in Pub/Sub or Logs**:
  - Cross-replica invalidation events transmit only the SHA-256 `sessionId` hash (`^[0-9a-f]{64}$`), never raw session tokens.
- **Fail-Fast Production Frontend URL (`apps/web/next.config.ts`, `apps/web/Dockerfile`, `docker-compose.yml`)**:
  - Removed the `http://127.0.0.1:4000` fallback; production builds (`next build` / `docker build`) and `docker compose` fail immediately if `NEXT_PUBLIC_API_URL` is missing or invalid.

---

## 3. Files Changed

| File | Purpose |
| --- | --- |
| [`apps/api/src/utils/proxy-trust.ts`](../../apps/api/src/utils/proxy-trust.ts) | IPv4/IPv6/CIDR trusted-proxy verification, safe `X-Forwarded-For` / `X-Real-IP` / `X-Forwarded-Proto` parsing |
| [`apps/api/src/types.ts`](../../apps/api/src/types.ts) | Added `AppBindings { remoteAddress?: string }` to `AppEnv` |
| [`apps/api/src/index.ts`](../../apps/api/src/index.ts) | Passed `srv.requestIP(req)` into `app.fetch`; started/stopped `SessionCleanupCoordinator` |
| [`apps/api/src/config/env.ts`](../../apps/api/src/config/env.ts) | Validated `DATAGRIP_TRUSTED_PROXIES` IP/CIDR entries at startup |
| [`apps/api/src/middleware/rate-limit.middleware.ts`](../../apps/api/src/middleware/rate-limit.middleware.ts) | Used `resolveClientIp()` and `atomicIncrementRateLimit()` + in-memory pruning |
| [`apps/api/src/middleware/security.middleware.ts`](../../apps/api/src/middleware/security.middleware.ts) | Used `resolveTrustedForwardedProto()` in `verifyCsrfOrigin()` |
| [`apps/api/src/middleware/auth.middleware.ts`](../../apps/api/src/middleware/auth.middleware.ts) | Used `resolveTrustedForwardedProto()` in `isHttpsRequest()` for `Secure` cookies |
| [`apps/api/src/services/redis.service.ts`](../../apps/api/src/services/redis.service.ts) | Added Lua `atomicIncrementRateLimit()`, `eval`/`publish` on `RedisLike`, bounded continuous reconnect |
| [`apps/api/src/services/session-cleanup.service.ts`](../../apps/api/src/services/session-cleanup.service.ts) | Redis Pub/Sub subscriber + periodic reconciliation + bounded-lifetime cleanup |
| [`apps/api/src/services/session.service.ts`](../../apps/api/src/services/session.service.ts) | Published session invalidation events on `revoke()` and expired `validate()` |
| [`apps/api/src/database/connection-manager.ts`](../../apps/api/src/database/connection-manager.ts) | Added `registeredAt`/`lastUsedAt` tracking, `listActiveSessionIdsInConnectionManager()`, `removeExpiredConnectionsInternal()` |
| [`apps/api/src/database/execution-manager.ts`](../../apps/api/src/database/execution-manager.ts) | Added `listActiveSessionIdsInExecutionManager()` |
| [`apps/api/src/database/index.ts`](../../apps/api/src/database/index.ts) | Exported new session/connection lifecycle helpers |
| [`apps/api/package.json`](../../apps/api/package.json) | Added `proxy-trust.test.ts` and `redis-hardening.integration.test.ts` to test scripts |
| [`apps/web/lib/api/client.ts`](../../apps/web/lib/api/client.ts) | Supported explicit `/` and `same-origin`; rejected missing/ambiguous production URLs |
| [`apps/web/next.config.ts`](../../apps/web/next.config.ts) | Added build/startup validation of `NEXT_PUBLIC_API_URL` in production |
| [`apps/web/Dockerfile`](../../apps/web/Dockerfile) | Removed `127.0.0.1:4000` default and enforced non-empty `NEXT_PUBLIC_API_URL` |
| [`deploy/nginx.conf`](../../deploy/nginx.conf) | Overwrote `X-Forwarded-For` and `X-Real-IP` with `$remote_addr`; set forwarded headers on `/health` |
| [`docker-compose.yml`](../../docker-compose.yml) | Enabled Redis AOF + `redis_data` volume, trusted Docker bridge CIDRs, required `NEXT_PUBLIC_API_URL`, configurable host ports |
| [`.env.example`](../../.env.example) | Documented Option A (same-origin `/`) vs Option B (direct API URL) and proxy trust |
| [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | Added web build URL checks and full-stack Docker Compose smoke test |
| [`apps/api/tests/proxy-trust.test.ts`](../../apps/api/tests/proxy-trust.test.ts) | Unit tests for proxy trust, IPv4/IPv6, CIDR, spoofing, CSRF proto, and env validation |
| [`apps/api/tests/integration/redis-hardening.integration.test.ts`](../../apps/api/tests/integration/redis-hardening.integration.test.ts) | Redis integration tests for atomic rate limiting, cross-replica cleanup, and recovery |
| [`apps/web/tests/api-client.test.ts`](../../apps/web/tests/api-client.test.ts) | Added same-origin `/` and `same-origin` production tests |

---

## 4. Architecture Decisions

### 4.1 Proxy Trust Model
- **Direct Access (`DATAGRIP_TRUST_PROXY=false`)**: All `X-Forwarded-*` and `X-Real-IP` headers are ignored; rate limiting uses `server.requestIP(req)` (defaulting to `127.0.0.1` in synthetic in-process tests), and protocol detection uses the request URL scheme.
- **Dedicated Docker Proxy Network (`docker-compose.yml`)**:
  - Broad private CIDRs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) were removed from `DATAGRIP_TRUSTED_PROXIES`.
  - `docker-compose.yml` defines an isolated `datagrip_proxy` bridge (`172.30.0.0/24`) where `proxy` (Nginx) is pinned to `172.30.0.10`.
  - `api` is configured with `DATAGRIP_TRUSTED_PROXIES=127.0.0.1,::1,172.30.0.10`, so **only** the Nginx proxy (or loopback) can supply forwarded headers; unrelated containers on `datagrip_internal` or `datagrip_proxy` cannot spoof `X-Forwarded-For`, `X-Real-IP`, or `X-Forwarded-Proto`.
  - `redis` is attached exclusively to `datagrip_internal` with zero host port bindings.
- **Reverse Proxy Parsing**: `deploy/nginx.conf` overwrites `X-Forwarded-For` and `X-Real-IP` with `$remote_addr`, and `proxy-trust.ts` walks `X-Forwarded-For` right-to-left skipping trusted proxy hops while rejecting malformed entries.

### 4.2 Cross-Replica Session Resource Cleanup
- **Process-Local Pools & Transactions**: `pg.Pool`, `mysql2.Pool`, and `ManagedTransaction` remain strictly process-local (never serialized to Redis).
- **Pub/Sub + Reconciliation**:
  - `RedisSessionStore.revoke()` and expired `validate()` publish `{ sessionId, reason, timestamp }` (where `sessionId` is the SHA-256 token hash) to `datagrip:events:session-revoked`.
  - Each API instance runs a `SessionCleanupCoordinator` with a dedicated Redis subscriber connection that rolls back active transactions and closes owned pools/configs for that `sessionId` only.
  - Missed Pub/Sub messages (e.g., during subscriber disconnect or Redis restart) are healed by:
    1. Immediate `reconcileNow()` on subscriber `ready` (reconnect).
    2. Periodic 30-second reconciliation checking Redis for locally owned `sessionId`s.
    3. Bounded resource lifetimes (`TRANSACTION_MAX_IDLE_MS = 10m` and `removeExpiredConnectionsInternal(sessionTtlMs)`).
  - **Real Multi-Process Test Topology (`multiprocess-session.integration.test.ts`)**: Spawns two independent Bun OS processes (`127.0.0.1:14101` and `127.0.0.1:14102`) with separate `globalThis` registries, registers real PostgreSQL 18 connections and an uncommitted transaction on Process A, revokes Session A on Process B (verifying Process A rolls back the uncommitted `INSERT` and keeps Session B intact), and kills Process A's Pub/Sub socket (`CLIENT KILL TYPE pubsub`) before revoking Session B to verify reconnect + reconciliation.

### 4.3 Redis Persistence & Recovery Policy
- **Decision**: Active sessions and revocation tombstones **must** survive planned or unexpected Redis restarts.
- **Configuration**: `redis:7-alpine` runs with `--appendonly yes --appendfsync everysec --save 60 1` backed by the `redis_data:/data` named volume, bound only to the internal `datagrip_internal` bridge network (zero host port bindings).
- **Data-Loss & Backup Expectations**: `appendfsync everysec` limits potential data loss on an ungraceful host crash to at most ~1 second of newly created/rotated sessions. Backups should snapshot the `redis_data` volume or trigger `BGSAVE` + copy `dump.rdb` / `appendonlydir`.
- **Outage Behavior**: In production/distributed mode, Redis outages fail closed (`503`) for session operations and rate limiting—never falling back to process-local in-memory state. `ioredis` reconnects automatically with bounded backoff (`min(times * 250, 5000)` ms).

### 4.4 Frontend API URL Configurations
- **Option A — Same-Origin Nginx Proxy (Recommended)**:
  - Set `NEXT_PUBLIC_API_URL=/` (or `same-origin`) and run `docker compose --profile proxy up -d`.
  - Nginx routes `/api/*` and `/health` to `api:4000` and `/` to `web:3000` on the same origin.
- **Option B — Direct Standalone API URL**:
  - Set `NEXT_PUBLIC_API_URL=https://api.datagrip.example.com` and include the frontend origin in `DATAGRIP_CORS_ORIGINS` (with `DATAGRIP_COOKIE_SAME_SITE=Lax` or `None` + HTTPS).

---

## 5. Tests Executed & Actual Results

### 5.1 Local Verification (Phase 5.1 + Phase 5.1.1)

| Check | Command | Status | Details |
| --- | --- | --- | --- |
| Linter & formatter | `bun run lint` | **PASS** | 164 files checked, 0 errors |
| Typecheck | `bun run typecheck` | **PASS** | `@datagrip/contracts`, `@datagrip/api`, `@datagrip/web` |
| Web unit tests | `bun run test:unit` | **PASS** | 47/47 passed (`api-client.test.ts`: 6, `contracts.test.ts`: 14, `database-ide.test.ts`: 27) |
| API unit & proxy-trust tests | `bun --filter @datagrip/api test` | **PASS** | 54/54 passed across 7 files (including internal-container spoofing tests in `proxy-trust.test.ts`) |
| Web production build (missing & same-origin URL) | `NEXT_PUBLIC_API_URL=""` / `"/"` `bun run build:web` | **PASS** | Empty URL fails fast; `/` builds cleanly |
| API production build | `bun run build:api` | **PASS** | Bundled 436 modules (`dist/index.js`, 2.44 MB) |
| API DB, Redis & Multi-Process integration | `REDIS_URL=redis://127.0.0.1:16379 DATAGRIP_DEPLOYMENT_MODE=distributed bun --filter @datagrip/api test:integration` | **PASS** | 11/11 passed across 5 files (PG 18, MySQL 8.4, MariaDB 11, Redis rate-limit, real multi-process session cleanup & `CLIENT KILL` reconnect reconciliation) |
| Docker Compose full-stack & proxy-isolation verification | `docker compose --profile proxy up -d --build --wait` + Compose network spoofing checks | **PASS** | Non-root UID (`100`), Redis isolated (`6379/tcp: null`), proxy `172.30.0.10` trusted, unrelated internal container `X-Forwarded-Proto`/`X-Forwarded-For` spoofing blocked (`403`/`429`), Redis & API restart persistence (`200`), and PG 18 / MySQL 8.4 / MariaDB 11 `SELECT 1` queries |

### 5.2 Remote GitHub Actions CI (`staging`)

- **Run `51780303271`** (commit `cc1b7ee`, `2026-12-25T11:48:34Z`): **PASS** ([run link](https://github.com/farhan-nahid/datagrip/actions/runs/51780303271))
  - `Lint, typecheck, and unit tests` -> `success`
  - `Dependency security audit` -> `success`
  - `Production build` -> `success`
  - `Docker Compose full-stack smoke test` -> `success`
  - `Database & Redis integration tests` -> `success`
  - `Playwright E2E (Chromium, Firefox, WebKit)` -> `success`
- *Note*: Phase 5.1.1's narrow-proxy and multi-process additions are verified locally above and will be executed in CI upon pushing the Phase 5.1.1 commit. Real production deployment to external cloud infrastructure remains outside the CI/local test scope.

---

## 6. Required GitHub Branch Protection Settings (`staging`)

Configure the following rules on `staging` in GitHub Repository Settings → Branches:

1. **Require a pull request before merging** (minimum 1 approval).
2. **Require status checks to pass before merging** (enable *Require branches to be up to date before merging*):
   - `Lint, typecheck, and unit tests`
   - `Dependency security audit`
   - `Production build`
   - `Docker Compose full-stack smoke test`
   - `Database & Redis integration tests`
   - `Playwright E2E (Chromium, Firefox, WebKit)`
3. **Restrict force pushes** and **Do not allow bypassing the above settings** (recommended).

---

## 7. Remaining Limitations

- **External Production Deployment**: CI and local Docker Compose tests verify the containerized topology end-to-end, but external cloud/DNS/TLS edge deployment must be verified in the target environment.
- **Process-Local DB Pools**: Active database connections and in-flight transactions remain bound to the handling API replica and are closed on replica shutdown/restart (`apps/api/src/index.ts` gracefully rolls back active transactions and closes pools on `SIGTERM`/`SIGINT`).

---

## 8. Production Deployment Checklist

1. Copy `.env.example` to `.env` and set `NODE_ENV=production`, `DATAGRIP_DEPLOYMENT_MODE=distributed`, `REDIS_URL=redis://redis:6379`, `DATAGRIP_BLOCK_PRIVATE_NETWORKS=true`.
2. Set `NEXT_PUBLIC_API_URL=/` (for Nginx same-origin proxy) or `https://api.example.com` (for direct API), and set `DATAGRIP_CORS_ORIGINS` to the exact production origin(s).
3. Configure `DATAGRIP_TRUST_PROXY=true` and `DATAGRIP_TRUSTED_PROXIES` to the exact reverse-proxy IP/CIDR range.
4. Terminate TLS at the edge proxy (`https://`) and verify `Set-Cookie` includes `Secure`, `HttpOnly`, and `SameSite=Strict` (or `Lax`).
5. Run `docker compose --profile proxy up -d --build --wait` and verify `GET /health/ready` returns `200`.

---

## 9. Rollback Procedure

1. Revert to the previous `staging` commit (`git revert` or `git checkout` of the prior Phase 5 commit).
2. Rebuild and restart the stack with `docker compose --profile proxy up -d --build --wait`.
3. If rolling back Redis persistence format is ever needed, stop `redis`, back up `redis_data`, and recreate the container.
