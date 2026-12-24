# Security and Sessions

Reference: [`../project/database-safety.md`](../project/database-safety.md), [`../standards/api-security.md`](../standards/api-security.md), [`../workflows/security-review.md`](../workflows/security-review.md).

## Session Model

- Cookie `datagrip_session` (defined in `lib/database/api-security.ts`): read via `getOrCreateSessionId()` using `await cookies()`; existing values must be length ≥ 16, else a new `crypto.randomUUID()` is returned. `attachSessionCookie` sets `httpOnly`, `sameSite: "strict"`, `path: "/"`, `secure` in production.
- Only `/api/db/connections` attaches the cookie for new sessions; other routes read the existing cookie. When adding a route that may be first contact, follow the same pattern.
- Server state in `globalThis.__datagripDbStore` (`configs`, `pgPools`, `mysqlPools`) and `globalThis.__datagripExecStore` (`activeQueries`, `transactions`) is process-local and per-session-checked, not encrypted or persisted. Restart wipes it.
- There is no authentication/account layer; this is a local IDE. Do not expose publicly without auth.

## Ownership Checks (Must Preserve)

- `getConnectionConfig(id, sessionId)` throws `"Unauthorized: connection does not belong to the active session."` on mismatch.
- `removeConnectionConfig(id, sessionId)` same check.
- `cancelActiveQuery(executionId, sessionId)` throws `"Unauthorized: cannot cancel another session's query."`.
- `executeManagedQuery` with `transactionId` requires tx exists, `tx.sessionId === sessionId`, `tx.connectionId === config.id`.
- `commitManagedTransaction`/`rollbackManagedTransaction` require matching `sessionId` (`"Unauthorized transaction access."`).
- Never call these without the session ID from the request or expose stored configs/queries across sessions.

## Request Hardening

- Every route starts with `verifyCsrfOrigin(request)`: if both `origin` and `host` headers exist, origin host must equal host; malformed origin throws. Do not skip for "internal" calls.
- `parseJsonWithLimit(request)` rejects `Content-Length` or text length > 2 MB before `JSON.parse`. Use it instead of `request.json()`.
- Zod schemas bound all fields (IDs ≤128, host ≤255, password ≤512, SQL ≤500,000, timeout 500–300000, grid ops 1–500). Keep bounds when adding fields.
- `sanitizeDbError(error)` redacts `postgresql://...@` style URLs and `password=...`. Use for every error response. Do not log raw request/config objects.
- Host policy `validateHostPolicy(host)`: always blocks metadata hosts `169.254.169.254`, `metadata.google.internal`, `100.100.100.200`; unless `ALLOW_ANY_DB_HOST=true`, in production only `localhost`, `127.0.0.1`, `::1`, and `ALLOWED_DB_HOSTS` entries are allowed. **Limitation:** no DNS resolution, no private IP range/IPv6 checks. Do not claim full SSRF protection; if asked to harden, implement resolution + blocked ranges carefully and test.

## Client Secrets

- Never write passwords to localStorage/Zustand persisted state. `connection-store` partialize strips password, forces `status: "disconnected"`, sets `requiresPassword` on saved live connections. Preserve.
- `ReconnectPasswordDialog` asks for password in memory after reload; do not add "remember password" client storage without an explicit secure design.
- `connectionUrl` is persisted as entered; avoid putting secrets there; do not add more URL-like secret fields.
- Do not persist query results/plans/logs (editor-store strips result/plan).
- Toast/console messages should not include credentials or full connection URLs.

## File and Command Safety for Agents

- Do not read/print `.env` secrets if any are added later or paste real credentials into docs/tests. Local test credentials (`dg_test`/`dg_test_password`, `dg_root_password` for Docker fixtures) are acceptable in test config only.
- Do not modify `test-results/` artifacts or commit generated files.
- Do not weaken tests that assert SSRF block, sanitization, session isolation, or validation.

## Review Checklist

- [ ] New/changed route calls CSRF, session, body-limit, validation, sanitized errors.
- [ ] Ownership checks on every connection/query/tx/cancel lookup.
- [ ] No secrets in localStorage, responses, logs, docs.
- [ ] Host policy not weakened; limitations documented.
- [ ] Destructive/EXPLAIN ANALYZE confirmation preserved.
- [ ] Tests updated/run and statuses reported honestly.

## Related

- [`../project/api-contracts.md`](../project/api-contracts.md)
- [`../project/database-safety.md`](../project/database-safety.md)
- [`../standards/api-security.md`](../standards/api-security.md)
- [`../skills/verify-database-safety/SKILL.md`](../skills/verify-database-safety/SKILL.md)
