# Database Safety Instructions

Applies to every change that touches SQL generation, API routes, adapters, execution manager, stores, or UI actions that read/write database state. Full reference: [`../project/database-safety.md`](../project/database-safety.md).

## Destructive SQL

- Never execute or introduce a path that executes `DROP`, `TRUNCATE`, `DELETE` without `WHERE`, or `ALTER ... DROP` without explicit user confirmation. Existing UI confirmations: `ConfirmDialog` (via `workspace-store.openConfirmDialog`), `DropDatabaseDialog` requiring the exact database name, and the maintenance-database drop guard in `PostgresAdapter.dropObject`. Keep them.
- Do not wire `confirmBeforeDrop` to skip confirmations; it is an unwired preference and must not become a bypass.
- `EXPLAIN ANALYZE` executes the statement. Keep the confirmation dialog before `runQuery(undefined, "explain_analyze")` and before any new analyze path.
- Never add a background/auto action that mutates schema or data without user trigger.

## Parameterization and Quoting

- Bind all values: `$1...` for PostgreSQL and `?` for MySQL/MariaDB. Existing examples: cancel queries, grid-edit `WHERE` and `SET` clauses.
- Quote identifiers with `quotePgIdent` / `quoteMysqlIdent`; never template-interpolate raw table/schema/column names from requests. Validate against live metadata where possible (grid-edit checks `adapter.getColumns`).
- Never interpolate unvalidated strings into SQL, including timeout values. Where numeric interpolation exists (`statement_timeout`, `max_execution_time`), keep `Math.floor` + Zod bounds (`timeoutMs` 500–300000).
- Do not enable `multipleStatements` on `mysql2`.

## Transactions

- Multi-step mutations must use one transaction with rollback on error. Grid-edit/import path does this (`BEGIN`/`COMMIT`/`ROLLBACK`); preserve it.
- Pinned transaction clients (`pgClient`, `mysqlConn`) must only be released by commit, rollback, or the 10-minute cleanup timer. Do not return them to pools elsewhere.
- Verify `tx.sessionId === sessionId` in every transaction operation (`executeManagedQuery` with `transactionId`, commit, rollback).

## Sessions and Credentials

- Every route lookup uses `getConnectionConfig(connectionId, sessionId)` from `getOrCreateSessionId()`. Never skip the `sessionId` argument. Cancel and transaction functions enforce `sessionId` too.
- Never store passwords in localStorage; `connection-store` `partialize` strips them and forces disconnected/requires-password flags. Do not log configs, URLs, or passwords. Use `sanitizeDbError` for API error bodies.
- Preserve `verifyCsrfOrigin`, `parseJsonWithLimit` (2 MB), Zod validation, and the host policy call before any connection attempt. Do not weaken `BLOCKED_METADATA_HOSTS` or the production allowlist; do not claim DNS/IP range SSRF protection exists (it does not).
- Do not expose cookies to JS or remove `httpOnly`/`sameSite`/`secure`.

## Cancellation

- Preserve `executionId` propagation from client (`editor-store.runQuery`) to `executeManagedQuery` and `/api/db/query/cancel`. Cancel marks `cancelled` before backend cancel (`pg_cancel_backend($1)` / `KILL QUERY ?`).
- Keep ownership check on cancel. Never cancel a query from another session. Preserve the `"Query cancelled by user."` mapping.
- Confirm user intent for stop actions as UX appropriate; do not add auto-cancel loops.

## Engine Parity

- Keep PostgreSQL and MySQL/MariaDB branches explicit. Do not apply `SET search_path` on MySQL or PostgreSQL-only `EXPLAIN` syntax on MySQL. MariaDB must not be treated as identical to MySQL for `max_execution_time` (current guard applies only `engine === "mysql"`).
- `getAdapterForConfig` throws for SQLite/MSSQL/MongoDB; do not claim or fake live support. Do not add adapters without following [`new-database-adapter.md`](./new-database-adapter.md) and tests.

## Verification

Add/update tests for every safety change (validation, quoting, sanitization, session isolation, timeout, cancel, rollback). Integration tests need Docker fixtures; if unavailable, report `BLOCKED`, not pass. See [`testing.md`](./testing.md).

## Related

- [`../standards/database-sql-safety.md`](../standards/database-sql-safety.md)
- [`../standards/api-security.md`](../standards/api-security.md)
- [`../skills/verify-database-safety/SKILL.md`](../skills/verify-database-safety/SKILL.md)
- [`transactions-and-cancellation.md`](./transactions-and-cancellation.md)
