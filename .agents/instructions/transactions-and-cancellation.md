# Transactions and Cancellation

Reference: [`../project/database-layer.md`](../project/database-layer.md), [`../project/database-safety.md`](../project/database-safety.md), skills [`../skills/manage-transactions/SKILL.md`](../skills/manage-transactions/SKILL.md) and [`../skills/debug-query-cancellation/SKILL.md`](../skills/debug-query-cancellation/SKILL.md).

## Managed Transactions (`lib/database/execution-manager.ts`)

- `beginManagedTransaction({ config, sessionId, database, schema })`:
  - Generates `tx-${crypto.randomUUID()}`.
  - PostgreSQL: gets a pool client via `getPgPool`, optionally `SET search_path TO ${quotePgIdent(schema)}, public;`, runs `BEGIN;`.
  - MySQL/MariaDB: gets a pool connection via `getMysqlPool`, calls `beginTransaction()`.
  - Registers `ManagedTransaction` in `globalThis.__datagripExecStore.transactions` with `sessionId`, `connectionId`, `database`, `schema`, `engine`, `status: "active"`, `createdAt`, pinned client, and a 10-minute `setTimeout` auto-rollback timer.
- `executeManagedQuery` with `transactionId` validates tx existence, `tx.sessionId === sessionId`, and `tx.connectionId === config.id`, then runs on the pinned client (`runOnPinnedTransaction`). PostgreSQL applies optional `SET LOCAL statement_timeout` when `timeoutMs >= 500`. MySQL transaction path does not apply `max_execution_time`.
- `commitManagedTransaction(txId, sessionId)` / `rollbackManagedTransaction(txId, sessionId)` verify ownership, clear the timer, commit/rollback and release the pinned connection, set status, and delete the tx in `finally`. Missing tx throws `"No active transaction found."`; wrong session throws `"Unauthorized transaction access."`.
- API route: `POST /api/db/transaction` uses a discriminated Zod union on `action` (`begin` with connectionId/database/schema?, `commit`/`rollback` with transactionId). Returns `{ ok: true, transactionId, createdAt }` for begin, `{ ok: true, status: "committed" | "rolled_back" }` for others.
- Client: `stores/editor-store.ts` has `transactionMode` (`"auto" | "manual"`), `activeTransactionId` (runtime-only, not persisted), `beginTransaction`, `commitTransaction`, `rollbackTransaction`. Manual execution begins a transaction before first query in the session; toolbar exposes Tx Auto/Manual, Commit, Rollback. End the transaction and clear `activeTransactionId` in UI when commit/rollback succeeds/fails appropriately and on config/session reset.

### Rules

- Never release a pinned `pgClient`/`mysqlConn` outside commit/rollback/error cleanup. Do not return them to pools while `status === "active"`.
- Preserve the 10-minute auto-rollback timer; clear it on commit/rollback to avoid double release. Keep `rollbackManagedTransaction(...).catch(() => {})` timer call safe.
- Do not run non-transaction queries on a pinned transaction client manually; route through `executeManagedQuery` with `transactionId`.
- Keep transaction checks in every path, including new endpoints.

## Query Execution / Cancellation

- `executeManagedQuery` non-transaction path:
  - PostgreSQL: pool client, `SELECT pg_backend_pid()`, register `ActiveQueryEntry` in `activeQueries` keyed by `executionId`/`config.id`/session, apply timeout (`SET LOCAL statement_timeout = <floor ms>;` and `SET statement_timeout = <floor ms>;` only when `timeoutMs >= 500`), `SET search_path` with quoted schema, run SQL, map results; on catch if cancelled throw `"Query cancelled by user."`; `finally` delete active entry and release client.
  - MySQL/MariaDB: pool connection, capture `conn.threadId`, register entry, apply `SET SESSION max_execution_time = <floor ms>` only when `config.engine === "mysql"`, run `conn.query(sql)`, map arrays or OK packet; same cancel catch; `finally` delete and release.
  - Unsupported engine throws.
- `cancelActiveQuery(executionId, sessionId)`:
  - Looks up `activeQueries` by executionId; returns `{ ok: false, message: "Query already completed or not found." }` if absent.
  - Checks `entry.sessionId !== sessionId` → throws `"Unauthorized: cannot cancel another session's query."`.
  - Sets `entry.cancelled = true` before issuing cancel.
  - PostgreSQL: `pool.query("SELECT pg_cancel_backend($1)", [backendPid])`.
  - MySQL/MariaDB: `pool.query("KILL QUERY ?", [mysqlThreadId])`.
  - Missing backend id returns `{ ok: false, message: "Backend process ID unavailable for cancellation." }`.
- Client `runQuery` creates an `executionId`, holds `AbortController`; `stopExecution` aborts fetch, POSTs `/api/db/query/cancel` `{ executionId }`, and resets executing state. Preserve `executionId` in state for the active query; replace/handle concurrent runs safely.
- Request timeout `timeoutMs` comes from preferences (`queryTimeoutMs` default 15000) and API clamps 500–300000. Keep numeric interpolation `Math.floor` guarded by bounds; do not interpolate strings.
- MariaDB does not get `max_execution_time` in current code. Do not claim timeout parity; if adding support, verify with MariaDB fixture.

## Test Coverage Expectations

- Integration tests exercise timeout (`timeoutMs` 500), `pg_cancel_backend` cancellation followed by a working query, session isolation, and rollback/commit on pinned client (`tests/integration/db-integration.test.ts`). Extend for changes. These require Docker fixtures; report `BLOCKED` if unavailable.
- Unit tests can cover schema validation and pure cancel/ownership helpers where exported.

## Related

- [`sql-editor-and-results.md`](./sql-editor-and-results.md)
- [`database-safety.md`](./database-safety.md)
- [`../project/database-layer.md`](../project/database-layer.md)
