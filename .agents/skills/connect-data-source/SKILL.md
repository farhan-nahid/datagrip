---
name: connect-data-source
description: Add, test, connect, disconnect, or reconnect a database data source through the connection dialog, connection store, and /api/db/connections session flow.
---

# Connect Data Source

## Purpose

Walk through creating and maintaining database connections in this app, including engine support limits, dialog validation, password handling, server session registration, and reload reconnection.

## When to Use

- Adding a PostgreSQL/MySQL/MariaDB data source, reconnecting after reload, disconnecting, or editing connection details.
- Modifying `connection-dialog.tsx`, `connectLiveServer`/`toggleConnectionStatus` in `connection-store.ts`, or `app/api/db/connections/route.ts`.

## Required Context

- [`../project/overview.md`](../../project/overview.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/state-management.md`](../../project/state-management.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- `components/connections/connection-dialog.tsx`, `stores/connection-store.ts`, `components/database-explorer/dialogs/reconnect-password-dialog.tsx`, `app/api/db/connections/route.ts`, `lib/database/connection-manager.ts`, `lib/database/api-security.ts`.

## Project Architecture

`ConnectionDialog` validates with react-hook-form + Zod and POSTs `connectionActionSchema` `{ action: "test" | "connect" | "disconnect", config }` to `/api/db/connections`. The route merges `connectionUrl` fields (`resolveConfigWithUrl`), validates host policy, selects adapter via `getAdapterForConfig`, calls `testConnection()`, and registers config in `globalThis.__datagripDbStore.configs` under the `datagrip_session` cookie session (returning version/latency/initialDatabase; attaches cookie if new). Only Postgres/MySQL/MariaDB have live adapters; SQLite/MSSQL/MongoDB `addConnection` stays local metadata. On success `connectLiveServer` marks connected/live/requiresPassword false and selects initial database. Persisted connections strip passwords, force `status: "disconnected"`, set `requiresPassword` for previously live connections, and rebuild database shells without schemas. After reload, connecting asks password in `ReconnectPasswordDialog` and calls `connectLiveServer` in memory. `disconnect` removes server config/pools for the session; delete calls `DELETE /api/db/connections?id=` with confirmation.

## Step-by-Step Workflow

1. Open "Add Data Source" (or edit existing connection); fill `#conn-name`, engine, `#conn-host`, `#conn-port`, `#conn-db` (initial/maintenance database), `#conn-user`, `#conn-pass`, SSL mode, optional color/URL.
2. Use Test Connection (`action: "test"`) for validation without registration; fix errors (sanitized) and retry.
3. Connect with "Connect & Discover" (`action: "connect"`); verify explorer shows connection + initial database and status connected.
4. For reload/reconnect: click connection → `ReconnectPasswordDialog` prompts for password (not persisted) → `connectLiveServer`.
5. Disconnect via store action; remove data source only through confirmed delete flow (server DELETE + store cleanup).
6. For implementation changes: keep schema/config bounds, URL merge precedence, host policy call, session cookie handling, pool teardown on disconnect/delete, and persistence stripping.
7. Test: unit schema tests; integration connection/discovery tests with fixtures; manual E2E or `npm run test:e2e` if built app + PG fixture available.

## Implementation Rules

- Maintain `connectionConfigSchema` bounds (id/name/host/database/user ≤128, host ≤255, password ≤512, port int 0–65535, sslMode enum, URL ≤1024).
- Password fallback: blank new password reuses previously registered password for same id/session in connections route. Do not log or persist password.
- Call `validateHostPolicy(merged.host)` before adapter creation/connection; keep `assert`-like throw handling via route catch.
- Do not pretend unsupported engines connect live; their path uses local `addConnection`/`updateConnection`.
- Preserve `requiresPassword: Boolean(c.isLive)` on persistence and database shell rebuild.

## Security Considerations

- Never persist password in localStorage/Zustand or log it; do not add client "remember password". `connectionUrl` is persisted as entered — avoid putting secrets there.
- Keep session cookie settings (`httpOnly`, `sameSite: strict`, `secure` prod) and cookie attachment only from connections route.
- Host policy blocks metadata hosts and production allowlist; note missing DNS/IP resolution as known limitation, don't overclaim.
- Use `confirm` dialog before deleting a connection/config; do not expose raw driver errors (use sanitized).

## Testing Requirements

- Unit: `connectionActionSchema` validation cases in `tests/database-ide.test.ts`; add sanitization/host cases for changes.
- Integration: connection, discovery, and session-isolation checks in `tests/integration/db-integration.test.ts` with Docker fixtures; record `BLOCKED` if unavailable.
- Typecheck/lint required; E2E if available.

## Common Mistakes

- Storing password in store persisted fields or forgetting `partialize` stripping.
- Omitting `validateHostPolicy` or session `sessionId` on `getConnectionConfig`.
- Treating SQLite/MSSQL/MongoDB as live engines in UI/docs.
- Forgetting to close pools on disconnect/delete or to remove config from server session.
- Breaking E2E selectors/ids or button labels.

## Completion Checklist

- [ ] Dialog fields/validation and connect/test actions work per engine support.
- [ ] Server registration/session cookie/ownership preserved.
- [ ] Password never persisted; reconnect flow intact.
- [ ] Host policy/security checks preserved; limitations accurate.
- [ ] Checks/tests run with recorded statuses.

## Related Instructions

- [`../instructions/security-and-sessions.md`](../../instructions/security-and-sessions.md)
- [`../instructions/database-explorer-and-dialogs.md`](../../instructions/database-explorer-and-dialogs.md)
- [`../instructions/api-route-changes.md`](../../instructions/api-route-changes.md)
