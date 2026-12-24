# Standard: API Security

All route handlers under `app/api/db/**` and client state handling must comply. Source: `lib/database/api-security.ts`, `lib/database/connection-manager.ts`, `lib/database/execution-manager.ts`. Reference: [`../project/api-contracts.md`](../project/api-contracts.md).

## Required Pipeline

Every route must, in order:

1. `verifyCsrfOrigin(request)` — reject when `Origin` host mismatches `Host` or origin is malformed.
2. `getOrCreateSessionId()` — cookie `datagrip_session` (valid length ≥16 else new UUID). Use sessionId for all ownership checks; attach cookie only where established (connections POST) or carefully when a route may create a session.
3. `parseJsonWithLimit(request)` — 2 MB cap on `Content-Length` and actual text; use instead of `request.json()`.
4. Zod validation with explicit bounds/enums/unions (cap strings, arrays, numbers). Shared schemas in `api-security.ts`; route-local allowed for cancel/transaction/grid-edit.
5. `getConnectionConfig(connectionId, sessionId)` — 404 `{ ok: false, error }` if inactive; throws on wrong session. Never accept configs inline for query execution.
6. Call manager/adapter functions only; no direct driver/pool creation in routes.
7. Return `{ ok: true, ... }` on success (cancel returns `{ ok, message }` as documented) and `{ ok: false, error: sanitizeDbError(error) }` on failure with consistent status (400 default, 404 inactive connection, 403 connections DELETE, 400 grid no-PK).

## Host Policy

- Call `validateHostPolicy(merged.host)` before connecting/testing in connections route.
- Blocked metadata hosts: `169.254.169.254`, `metadata.google.internal`, `100.100.100.200`.
- All non-metadata hosts are allowed by default with DNS resolution pinning, while cloud metadata endpoints are always blocked.
- **Known limitation:** string-only checks; no DNS resolution or private IP/IPv6 range validation. Do not claim comprehensive SSRF protection. Any hardening must add resolution+range checks and tests.

## Session and Credentials

- Cookie flags: `httpOnly`, `sameSite: "strict"`, `path: "/"`, `secure` in production. Do not expose cookie to client JS or alter flags without review.
- Server configs/pools/active queries/transactions live in `globalThis` maps keyed by session/connection; verify ownership on read/remove/cancel/transaction/execute. Process-local memory means restart/multi-worker limitations; document, don't bypass.
- Passwords are stripped from localStorage persistence; passwords never logged or returned. `connectionUrl` is persisted as entered — treat as secret-bearing; do not add secret fields.
- Error responses use `sanitizeDbError` (`postgresql|postgres|mysql|mariadb://...@` → `***:***@`, `password=...` → `***`). Do not return raw error objects/configs.

## Input Bounds (current)

- `connectionConfigSchema`: id/name/host/database/username ≤128/255, password ≤512, port int 0–65535, engine enum, SSL enum, URL ≤1024.
- `queryRequestSchema`: SQL 1–500,000; timeout int 500–300,000; schema ≤128; executionId/transactionId ≤128.
- `discoverRequestSchema`: actions enum, fields ≤128, object type enum.
- `objectsRequestSchema`: discriminated create/rename/drop/truncate, names ≤128.
- `gridEditRequestSchema`: operations 1–500; cell values string/number/boolean/null; PK/column checks server-side.
- Keep new fields bounded similarly.

## Client Expectations

- Check both `res.ok` and `{ ok, error }`; show sanitized error via toast/message; don't swallow.
- Preserve confirmation dialogs for destructive actions and EXPLAIN ANALYZE; do not bypass with direct fetch.
- Never expose backend secrets in UI or persisted state.

## Evidence

Unit tests for schema/sanitize/host policy (`tests/database-ide.test.ts`); integration tests for session isolation/timeout/cancel/transactions (`tests/integration/db-integration.test.ts`) require Docker fixtures. Report `PASS`/`FAIL`/`NOT RUN`/`BLOCKED` honestly.
