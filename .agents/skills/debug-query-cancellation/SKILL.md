---
name: debug-query-cancellation
description: Trace and debug query cancellation in the DataGrip IDE across AbortController, executionId tracking, /api/db/query/cancel, pg_cancel_backend, and MySQL KILL QUERY.
---

# Debug Query Cancellation

## Purpose

Provide the end-to-end cancellation model and troubleshooting steps for stopping running queries and modifying cancellation behavior without breaking ownership or cleanup.

## When to Use

- Stop button/cancel not terminating a query, leaving UI stuck executing, or returning unexpected messages.
- Modifying `stopExecution` in `editor-store.ts`, `cancelActiveQuery` in `execution-manager.ts`, or `/api/db/query/cancel`.

## Required Context

- [`../project/database-layer.md`](../../project/database-layer.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md).
- `stores/editor-store.ts` (`runQuery`, `stopExecution`), `lib/database/execution-manager.ts` (`activeQueries`, `cancelActiveQuery`), `app/api/db/query/cancel/route.ts`, `components/sql-editor/editor-toolbar.tsx`.

## Project Architecture

`runQuery` generates an `executionId` and keeps an `AbortController`. Non-transaction `executeManagedQuery` registers `ActiveQueryEntry` in `globalThis.__datagripExecStore.activeQueries` with sessionId, connectionId, database, engine, and backend ID (`pg_backend_pid()` for PostgreSQL; `conn.threadId` for MySQL/MariaDB). `stopExecution` aborts the client fetch and POSTs `{ executionId }` to `/api/db/query/cancel`. The route validates CSRF/session/Zod and calls `cancelActiveQuery(executionId, sessionId)`: missing entry → HTTP 200 `{ ok:false, message: "Query already completed or not found." }`; wrong session → throws (HTTP 400 `{ ok:false, error }` `"Unauthorized: cannot cancel another session's query."`); otherwise marks `entry.cancelled = true` then runs `SELECT pg_cancel_backend($1)` or `KILL QUERY ?`. The running query's catch checks `entry.cancelled` and throws `"Query cancelled by user."`; `finally` removes entry and releases client. Transactions may not expose active query id in the same way; verify source paths when debugging.

## Step-by-Step Workflow

1. Reproduce with a long query (e.g., `SELECT pg_sleep(5)` on PG fixture) and observe `isExecuting`, executionId, toolbar Stop state.
2. Confirm client sends cancel: check network `/api/db/query/cancel` body `{ executionId }` and fetch abort behavior.
3. Inspect server logs/behavior: entry presence, `entry.sessionId === sessionId`, `backendPid`/`mysqlThreadId` availability, cancel query result, `entry.cancelled` catch translation.
4. Verify the in-flight request rejects and UI `isExecuting` resets, output/history/messages record error; subsequent query succeeds (no leaked/broken pool connection).
5. For bugs in ownership, preserve session check; add/adjust integration test `"enforces query timeout and real pg_cancel_backend cancellation"` and session isolation test.
6. Run tests with Docker fixtures; report `BLOCKED` if services unavailable.

## Implementation Rules

- Preserve `executionId` generation/propagation and active entry registration/deletion in `finally`.
- Mark `cancelled = true` before issuing backend cancel so fast completion race is translated consistently.
- Keep `pg_cancel_backend($1)`/`KILL QUERY ?` parameterization and session ownership checks.
- Keep cancel route response shape (direct `{ ok, message }` or error); client must handle both.
- Ensure `stopExecution` resets `isExecuting` appropriately in both success/failure/abort paths and doesn't leave controller stale.
- Cancellation is best-effort; handle already-completed normal outcome gracefully.

## Security Considerations

- Never allow cancelling another session's query; keep `"Unauthorized: cannot cancel another session's query."`.
- Do not leak execution internals/credentials in errors; route sanitizes errors.
- Keep CSRF/session/Zod/body limit on cancel route.
- Avoid SOQL/SQL injection via thread/PID — only use validated numeric backend IDs via parameterized queries (`$1`, `?`). `KILL QUERY ?` with mysql2 placeholders is current pattern; verify if altering.

## Testing Requirements

- Integration tests in `tests/integration/db-integration.test.ts`: timeout enforcement, `pg_cancel_backend` cancellation followed by healthy query, cross-session denial, MySQL cancellation. Require Docker fixtures (`docker-compose.test.yml`).
- Unit tests for any new exported helper/schema.
- Typecheck/lint; report exact statuses.

## Common Mistakes

- Removing active entry too early or failing to delete in `finally`, causing leaked entries/released connections.
- Checking session ownership after cancelling or not at all.
- Calling cancel without setting `entry.cancelled`, so original error isn't translated.
- Assuming MySQL `KILL QUERY ?` accepts unparameterized string/ID on all drivers.
- Leaving UI `isExecuting` true after abort/error.
- Claiming cancellation works for SQLite/MSSQL/MongoDB (unsupported adapters).

## Completion Checklist

- [ ] Client abort + cancel POST with matching executionId.
- [ ] Server active entry registered/cleaned; session check and cancelled flag order correct.
- [ ] Backend cancel parameterized for PG/MySQL; response/error handling consistent.
- [ ] UI state resets; subsequent queries succeed.
- [ ] Tests/checks run or blocked with honest statuses.

## Related Instructions

- [`../instructions/transactions-and-cancellation.md`](../../instructions/transactions-and-cancellation.md)
- [`../instructions/security-and-sessions.md`](../../instructions/security-and-sessions.md)
- [`../project/database-layer.md`](../../project/database-layer.md)
