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

- Grid-edit validates every operation (columns, PK presence/values, expected values) and builds all SQL before opening a transaction, so an invalid batch never executes partial SQL. All operations run in one `BEGIN`/`COMMIT` transaction and roll back on error. Imports (up to 500 inserts) reuse grid-edit and therefore share the transaction boundary.
- Updates/deletes require a primary key (composite PKs supported). `expectedValues` is optional for API compatibility but DataGrid sends expected values for changed columns (and all row columns on delete); any update/delete matching 0 rows returns HTTP 409 and rolls back the whole batch. Updates/deletes affecting more than 1 row fail and roll back. Inserts must affect exactly 1 row.
- Managed transactions use pinned clients/connections. Never return a pinned client to the pool while a transaction is open; release only in commit, rollback, connection-loss cleanup, or the 10-minute auto-rollback cleanup timer. Activity resets the idle timer.
- If an operation requires multiple statements that must succeed or fail together, wrap them in `BEGIN`/`COMMIT` with rollback on error, not independent autocommit calls.
- Commit/rollback must verify session ownership before touching the transaction; never bypass `commitManagedTransaction`/`rollbackManagedTransaction`.
- PostgreSQL timeout/schema settings must be captured before changing and restored in `finally` on the same pooled client. For manual transactions, per-statement timeout uses transaction-local `set_config('statement_timeout', <ms>, true)` from the captured base timeout so the previous statement's timeout cannot leak to the next statement. `search_path` for the transaction is restored/discarded with the pinned client lifecycle.
- PostgreSQL `COMMIT` on an aborted transaction returns command `ROLLBACK`; `commitManagedTransaction` must surface this as a failure, not report `committed`.
- MySQL/MariaDB session timeout settings must be captured and restored per acquired connection; `max_execution_time` (MySQL, milliseconds) or `max_statement_time` (MariaDB, seconds with 3 decimals) is set only for the query/statement and restored before release. Connections are destroyed on connection-loss errors instead of returned to the pool.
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

- `stopExecution` in `editor-store` aborts the in-flight fetch and calls `POST /api/db/query/cancel` with the `executionId`. Cancellation marks the entry `cancelled = true` and `cancelRequested = true` before issuing `pg_cancel_backend` / `KILL QUERY`.
- Confirm intent before user-initiated cancellation of long/mutating queries (the UI confirms stop when appropriate; preserve any confirmation interaction). Never issue cancel for another session's execution; the server rejects it.
- Cancellation results must be truthful: accepted backend cancellation returns `{ ok: true, message: "Cancelled PostgreSQL backend PID <pid>" }` or `"Cancelled MySQL thread <id>"`; unknown/completed queries, unavailable backend IDs, and rejected `pg_cancel_backend`/`KILL QUERY` attempts return `{ ok: false, message }` (HTTP 200 for normal cancellation outcomes, cross-session throws HTTP 403). If cancellation was accepted, report success consistently even if the query completion cleanup races ahead of the cancel response.
- The canceled query's error is translated to `"Query cancelled by user."` only for explicit user cancellation (`pg_cancel_backend` SQLSTATE 57014 with user-request text, or MySQL/MariaDB `ER_QUERY_INTERRUPTED`/errno 1317). PostgreSQL statement timeout uses SQLSTATE 57014 too and must remain a timeout error, not a user cancellation.
- Cancellation racing with timeout/completion must settle without leaking or poisoning pooled connections; preserve the timeout/cancel race tests.

## Deployment Topology

- Server state (session configs, pools, active queries, managed transactions) is process-local `globalThis` memory. This build supports exactly one application instance. `assertSupportedDeploymentTopology()` runs at the API session boundary and fails closed with HTTP 503 when `DATAGRIP_DEPLOYMENT_MODE` is set to anything other than `single`/`single-instance` (unset defaults to single). Do not claim horizontal scaling, serverless multi-instance, or multi-worker shared state; supporting it requires shared session/query/transaction state and cross-instance cancel routing.

## EXPLAIN ANALYZE Warning

- `EXPLAIN ANALYZE` executes the statement, including writes. The editor toolbar shows a confirmation dialog warning that the query will be executed before calling `runQuery(undefined, "explain_analyze")`.
- Any new path that runs `explain_analyze` (command palette, menus, terminal, API endpoint) must carry an explicit user warning/confirmation and show the SQL being analyzed. Never auto-run ANALYZE on selection/save.
- Do not confuse plain `EXPLAIN` (planner estimate, no execution) with `EXPLAIN ANALYZE`.

## Host Policy and Request Hardening

- `verifyCsrfOrigin(request)` requires a valid `Host` header and a non-missing, non-`null`, same-scheme/same-host `Origin` (no credentials, path, query, hash, whitespace, or comma), validates forwarded protocol when present, and rejects `Sec-Fetch-Site` values other than `same-origin`/`none`. Missing `Origin` on mutations is rejected. Applied to every `/api/db/*` route.
- `parseJsonWithLimit` validates `Content-Length` when present, enforces a 2 MB UTF-8 request cap before parsing, rejects empty bodies, and returns a clear error for invalid JSON.
- `resolveAndValidateHost(host)` in `lib/database/host-policy.ts` runs before connecting/registering etc. It rejects metadata hostnames and literal IPs blocked by policy, resolves hostnames once via DNS with all answers collected, validates every answer, and rejects mixed public/private answers. It returns a pinned validated address/family so later DNS changes (rebinding) cannot redirect pool connections; `connection-manager` connects to `resolvedAddress` and preserves TLS SNI `servername` for hostnames.
- Blocked by default: loopback, RFC1918 private, link-local, multicast, unspecified/reserved, CGNAT, documentation, benchmarking, IPv6 ULA/site-local/link-local/multicast/documentation/NAT64/6to4, and IPv4-mapped IPv6 forms. Allow private/loopback only when the hostname or IP is explicitly listed in `ALLOWED_DB_HOSTS`. Cloud metadata hostnames/IPs (`169.254.169.254`, `169.254.170.2`, `100.100.100.200`, `metadata.google.internal`, `fd00:ec2::254`, etc.) are always blocked even when allowlisted.
- In production (`NODE_ENV=production`), public hosts require `ALLOWED_DB_HOSTS` unless `ALLOW_ANY_DB_HOST=true`; `ALLOW_ANY_DB_HOST` does not bypass blocked private/loopback/metadata ranges. In non-production, public IPs are permitted but private/loopback still require explicit allowlisting.
- Keep Zod request schemas bounded (lengths, port 0–65535, timeout 500–300000, max 500 grid ops, max 500,000 SQL chars).

## Engine-Specific Safety

- PostgreSQL vs MySQL/MariaDB identifier quoting, placeholders, schema handling, timeout settings, cancel mechanisms, and EXPLAIN syntax differ. Never apply one engine's SQL syntax to the other.
- MariaDB uses `SET SESSION max_statement_time = <seconds>` (3-decimal precision) while MySQL 8 uses `SET SESSION max_execution_time = <milliseconds>`. Both are captured/restored per acquired connection. Do not apply MySQL's `max_execution_time` to MariaDB. `SLEEP()` may return normally when interrupted by timeout/cancel on MySQL/MariaDB; timeout/cancel tests use expensive SELECTs instead.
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
