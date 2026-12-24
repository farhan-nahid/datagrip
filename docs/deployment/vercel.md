# Vercel Deployment Guide

This document describes how to deploy DataGrip on Vercel using the current single-instance/Fluid Compute architecture, including environment variables, serverless limits, and remaining production blockers.

## Environment Variables

Configure these variables in the Vercel Project Settings (**Production** and **Preview**):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `ALLOWED_DB_HOSTS` | **Yes (Production)** | _(empty)_ | Comma-separated allowlist of permitted database hostnames or IPs (e.g., `db.example.com,198.51.100.10`). Required in production because `ALLOW_ANY_DB_HOST=true` is blocked without user authentication. Cloud metadata IPs/hostnames remain always blocked. |
| `ALLOW_ANY_DB_HOST` | No | `false` | Blocked in production for unauthenticated requests (`Unauthorized` error). Only `ALLOWED_DB_HOSTS` permits remote hosts in production without auth. |
| `DATAGRIP_DEPLOYMENT_MODE` | No | `single` | Must be `single` or `single-instance`; any other value fails closed with HTTP `503`. |
| `DATAGRIP_POOL_MAX` | No | `2` (serverless) / `5` (local) | Max connections per `${connectionId}::${database}` pool (clamped `1..10`). Keeping `2` in serverless limits DB connection pressure while still allowing concurrent query + cancel. |
| `DATAGRIP_QUERY_RESULT_LIMIT` | No | `500` | Default server-side pagination page size for wrappable `SELECT`/`WITH` statements. |
| `DATAGRIP_QUERY_RESULT_LIMIT_MAX` | No | `5000` | Maximum server-side pagination page size. |

## Serverless Configuration & Limits

- **Runtime & `maxDuration`**: [app/api/db/query/route.ts](../../app/api/db/query/route.ts) explicitly sets `runtime = "nodejs"` and `maxDuration = 60` (compatible with Vercel Hobby and Pro plans).
- **Query timeouts**: `resolveQueryTimeoutMs()` in [lib/database/execution-manager.ts](../../lib/database/execution-manager.ts) defaults to `30_000` ms and clamps client-supplied `timeoutMs` to `55_000` ms when `VERCEL=1` (leaving a 5-second buffer before the 60s `maxDuration` cutoff). Client requests in [stores/editor-store.ts](../../stores/editor-store.ts) are also clamped to `55_000` ms.
- **Connection pool cleanup**: In serverless (`VERCEL=1`), pools use `maxConnections = 2`, `idleTimeoutMillis = 15_000`, and `allowExitOnIdle = true` ([lib/database/connection-manager.ts](../../lib/database/connection-manager.ts)).

## Remaining Production Blockers

1. **Process-local state across serverless instances**: Registered connection configs (`globalThis.__datagripDbStore`), connection pools, active query PIDs/thread IDs, and pinned transactions (`globalThis.__datagripExecStore`) are stored in process memory. Vercel Fluid Compute may reuse warm instances, but consecutive requests (`connect` → `query`, `begin` → `commit`/`rollback`, or `query` → `cancel`) are not guaranteed to hit the same instance. Serverless timeouts do **not** solve persistent multi-request transaction or cross-instance cancellation limitations.
2. **No user authentication**: `datagrip_session` is an anonymous `httpOnly`/`sameSite: strict` session cookie. Use `ALLOWED_DB_HOSTS` strictly and add an authentication layer before exposing arbitrary database access.

## Deployment & Rollback

1. Set `ALLOWED_DB_HOSTS` in Vercel Environment Variables for Production (and Preview if testing against remote DBs).
2. Deploy via `git push origin main` (or `vercel --prod`).
3. Verify `GET /` returns `200` and `POST /api/db/query` enforces CSRF (`400` without `Origin`, `404` for inactive connection).
4. **Rollback**: In the Vercel Dashboard → **Deployments**, select the previous healthy deployment and click **Promote to Production**.
