# Database Safety

This document is the authoritative safety reference. [`../instructions/database-safety.md`](../instructions/database-safety.md) and [`../standards/database-sql-safety.md`](../standards/database-sql-safety.md) apply the same rules.

## Never Run Silent Destructive SQL

Destructive operations include `DROP`, `TRUNCATE`, `DELETE` without a `WHERE` clause, `ALTER TABLE ... DROP`, and dropping databases/schemas. Rules in the current codebase:

- Explorer/dialog actions for drop table/schema/column, truncate table, drop database, and delete data source require explicit user conformation through `ConfirmDialog`/`DropDatabaseDialog` before calling store/API methods.
- `DropDatabaseDialog` requires typing the exact database name and `PostgresAdapter.dropObject` rejects dropping the configured initial/maintenance database with an explanatory error.
- DELETE/UPDATE through the grid is staged, previewed as SQL, and applied only on explicit Apply, using `pkValues` in the `WHERE` clause.
- Never add a route, menu action, store action, or automation that drops/truncates without confirmation. Do not remove or short-circuit existing confirmation dialogs even when a preference snapshot (`confirmBeforeDrop`) is false — that preference is not wired to bypass confirmations.
- Never run destructive SQL against real user databases in tests; use the Docker fixture databases from `docker-compose.test.yml`.

## Parameterization and Identifier Quoting

- Values must be bound parameters: `$1, $2...` with `pg`, `?` with `mysql2`. Examples already in source: `SELECT pg_cancel_backend($1)`, `KILL QUERY ?`, `WHERE "id" = $1`, `WHERE \`id\` = ?`, grid-edit `pkValues` and `changes`.
- Identifiers (table, schema, column, database names) cannot be parameterized in PostgreSQL/MySQL; they must be quoted with `quotePgIdent` (`"` doubled) or `quoteMysqlIdent` (backtick doubled) after validation/whitelisting. Never interpolate raw request strings into SQL.
- Never concatenate user-supplied cell values into SQL strings. If you find yourself building `SET col = '...'` from a value, stop and parameterize.
- Timeout numbers are interpolated only after `Math.floor` numeric validation (`timeoutMs` Zod min 500 max 300000); keep that constraint if editing.
- Validate requested columns/objects against live metadata where applicable (grid-edit does this via `adapter.getColumns`).
- Multi-statement SQL is disabled for MySQL pools (`multipleStatements` not set); do not enable it.

## Transaction Boundaries

- Grid-edit runs all operations in one `BEGIN`/`COMMIT` transaction and rolls back on error. Imports (up to 500 inserts) reuse grid-edit and therefore share the transaction boundary.
- Managed transactions use pinned clients/connections. Never return a pinned client to the pool while a transaction is open; release only in commit, rollback, or the 10-minute auto-rollback cleanup timer.
- If an operation requires multiple statements that must succeed or fail together, wrap them in `BEGIN`/`COMMIT` with rollback on error, not independent autocommit calls.
- Commit/rollback must verify session ownership before touching the transaction; never bypass `commitManagedTransaction`/`rollbackManagedTransaction`.
- Do not set `statement_timeout` or `search_path` in a way that leaks across pool clients; PostgreSQL session settings are reapplied per acquired client/transaction. `SET LOCAL statement_timeout` is transaction-local; the additional `SET statement_timeout` applies for the checked-out client and should not be assumed to be reset globally except via `DISCARD`/new session (source currently sets both on the acquired client; keep behavior tested).
- Postgres pool default `statement_timeout` is 30s; request `timeoutMs` overrides per execution when provided (`>= 500`). Do not silently extend timeouts.

## Credentials and Secret Handling

- Passwords are never written to localStorage: `connection-store` `partialize` strips `password` and forces `status: "disconnected"`, `requiresPassword: Boolean(c.isLive)`.
- After reload, `ReconnectPasswordDialog` asks for the password in memory and calls `connectLiveServer`; it does not store the password in browser storage.
- Server-side configs (including passwords) live only in `globalThis.__datagripDbStore` keyed to session cookies; they disappear on restart. Do not log configs, request bodies, or connection URLs.
- API errors go through `sanitizeDbError()` which redacts `postgresql://user:pass@` style URLs and `password=...` parameters. Do not return raw `error.message` without sanitization; new fields must not add secrets.
- `connectionUrl` is currently saved as entered in localStorage — treat it as a secret-bearing field: do not put real credentials in docs/tests and consider clearing it before persistence if working on that area.
- Avoid putting real credentials in tests/examples. Docker fixture values (`dg_test_password`, root) are local test credentials only.
- Session cookie `datagrip_session` is `httpOnly`, `sameSite: strict`, `secure` in production. Do not expose it to client JavaScript or remove attributes.

## Session Isolation and Authorization

- Every server config lookup must pass `sessionId` from `getOrCreateSessionId()`: `getConnectionConfig(id, sessionId)` throws on cross-session access; `removeConnectionConfig(id, sessionId)` and `cancelActiveQuery(execId, sessionId)` and transaction commit/rollback/execute check ownership.
- `activeQueries` and `transactions` are keyed but session-checked; never look up by id and run without verifying `sessionId` and `connectionId`.
- Do not add an endpoint that accepts a connection config inline and runs queries without registration/ownership (the only route that registers is `/api/db/connections`).
- Client tabs/connections from different browser sessions are not shared; server state is per cookie session. Keep it that way.
- Note limitation: the cookie is an anonymous session identifier, not authentication. Do not claim multi-user auth exists.

## Cancellation

- `stopExecution` in `editor-store` aborts the in-flight fetch and calls `POST /api/db/query/cancel` with the `executionId`. Cancellation marks the entry `cancelled = true` before issuing `pg_cancel_backend` / `KILL QUERY`.
- Confirm intent before user-initiated cancellation of long/mutating queries (the UI confirms stop when appropriate; preserve any confirmation interaction). Never issue cancel for another session's execution; the server rejects it.
- The canceled query's error is translated to `"Query cancelled by user."`; preserve that mapping and do not turn cancellation into a generic success.
- Cancellation is best-effort after completion (`Query already completed or not found.` is an expected normal outcome). Do not treat it as fatal.

## EXPLAIN ANALYZE Warning

- `EXPLAIN ANALYZE` executes the statement, including writes. The editor toolbar shows a confirmation dialog warning that the query will be executed before calling `runQuery(undefined, "explain_analyze")`.
- Any new path that runs `explain_analyze` (command palette, menus, terminal, API endpoint) must carry an explicit user warning/confirmation and show the SQL being analyzed. Never auto-run ANALYZE on selection/save.
- Do not confuse plain `EXPLAIN` (planner estimate, no execution) with `EXPLAIN ANALYZE`.

## Host Policy and Request Hardening

- `verifyCsrfOrigin(request)` compares `Origin` host to `Host` header on every route.
- `parseJsonWithLimit` enforces 2 MB request cap before parsing.
- `validateHostPolicy(host)` blocks metadata hostnames/IPs (`169.254.169.254`, `metadata.google.internal`, `100.100.100.200`) and in production requires host to be localhost/loopback or listed in `ALLOWED_DB_HOSTS` unless `ALLOW_ANY_DB_HOST=true`.
- **Known limitation:** validation is string-based only. It does not resolve DNS, block private RFC1918 ranges, or normalize alternate IP encodings/IPv6 private ranges. Do not describe this as complete SSRF protection; fixing it requires DNS resolution and IP-range validation before connecting.
- Keep Zod request schemas bounded (lengths, port 0–65535, timeout 500–300000, max 500 grid ops, max 500,000 SQL chars).

## Engine-Specific Safety

- PostgreSQL vs MySQL/MariaDB identifier quoting, placeholders, schema handling, timeout settings, cancel mechanisms, and EXPLAIN syntax differ. Never apply one engine's SQL syntax to the other.
- MariaDB does not honor `max_execution_time` the same way; `execution-manager` intentionally applies it only for `engine === "mysql"`. Do not remove that guard without testing MariaDB.
- MySQL `multipleStatements` stays off; do not enable it to run scripts. Use single statements or explicitly split with tested behavior.
- Do not implement SQLite/MSSQL/MongoDB as if live; `getAdapterForConfig` throws for them and UI must not claim live connectivity.

## Checklist for DB-Touching Changes

- [ ] All values parameterized; all identifiers quoted.
- [ ] Destructive paths require explicit confirmation and are not reachable silently.
- [ ] Transaction atomicity preserved; pinned clients released only in commit/rollback/error paths.
- [ ] Session ownership checks present on every new lookup/operation.
- [ ] Errors sanitized; no secrets in logs, responses, localStorage, or docs.
- [ ] Cancel preserves ownership checks and executionId tracking.
- [ ] `EXPLAIN ANALYZE` warnings remain before execution.
- [ ] Engine differences preserved and documented.
