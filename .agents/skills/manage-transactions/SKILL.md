---
name: manage-transactions
description: Use and modify manual/auto transaction behavior in the DataGrip IDE, including pinned clients, commit/rollback, 10-minute cleanup, and session checks.
---

# Manage Transactions

## Purpose

Explain how transactions work in this repository from the toolbar and `editor-store` through `/api/db/transaction` to pinned server clients, and how to safely modify or debug transaction behavior.

## When to Use

- Switching Tx Auto/Manual, committing/rolling back, or debugging transaction state.
- Changing `beginManagedTransaction`/`commitManagedTransaction`/`rollbackManagedTransaction`, `executeManagedQuery` transaction path, or editor transaction UI.

## Required Context

- [`../project/database-layer.md`](../../project/database-layer.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md).
- `lib/database/execution-manager.ts`, `app/api/db/transaction/route.ts`, `stores/editor-store.ts`, `components/sql-editor/editor-toolbar.tsx`, `components/layout/top-navbar.tsx`.

## Project Architecture

`useEditorStore.transactionMode` (`"auto"`/`"manual"`), `activeTransactionId` (runtime-only), and actions `setTransactionMode`, `beginTransaction`, `commitTransaction`, `rollbackTransaction` drive the UI. In manual mode, `runQuery` begins a transaction via `POST /api/db/transaction { action: "begin", connectionId, database, schema? }` if none active and includes `transactionId` on each `/api/db/query` call. Server `beginManagedTransaction` pins a `pg` PoolClient or `mysql2` PoolConnection, optionally sets PG `search_path`, begins the transaction, stores it under `tx-<uuid>` in `globalThis.__datagripExecStore.transactions`, and schedules a 10-minute auto-rollback. `executeManagedQuery` with `transactionId` checks tx existence, session ownership, and `connectionId` before running on the pinned connection. Commit/rollback check session ownership, clear timer, commit/rollback, release, and delete.

## Step-by-Step Workflow

1. Ensure active connection and desired database/schema.
2. Toggle Tx to Manual in toolbar/navbar; run first statement → transaction begins automatically (or use explicit begin through store).
3. Execute queries; all included `transactionId` route to the pinned connection.
4. Commit or rollback from toolbar/navbar; verify `activeTransactionId` cleared and UI mode consistent.
5. For debugging/implementation: inspect `execStore.transactions` lifecycle, route schema (`transaction/route.ts`), and store error handling; ensure timers cleared on commit/rollback.
6. Add/adjust integration tests for isolation/rollback/commit and session checks; run with Docker fixtures.

## Implementation Rules

- Never release pinned `pgClient`/`mysqlConn` outside commit, rollback, or cleanup timer. Delete tx from map in `finally`.
- Preserve session and connection-id checks in execution and commit/rollback. Do not reuse a transaction id across connections/sessions.
- Keep 10-minute timer auto-rollback; clear timeout on manual commit/rollback to prevent double release.
- PostgreSQL transaction path may apply `SET LOCAL statement_timeout` when `timeoutMs >= 500`; MySQL transaction path currently does not apply `max_execution_time` — keep/document.
- Do not persist `activeTransactionId`; editor-store `partialize` excludes it.

## Security Considerations

- `"Unauthorized transaction access."` / `"Transaction is not active or unauthorized."` must remain for cross-session/wrong-connection access.
- Do not accept inline connection configs in transaction routes; always lookup session config for begin.
- Values/identifiers still require parameterization/quoting inside transactions; `SET search_path` uses `quotePgIdent`.
- Do not expose transaction internals or credentials in errors; sanitize at route.

## Testing Requirements

- Integration test `"isolates, rolls back, and commits on a pinned client"` and session isolation tests in `tests/integration/db-integration.test.ts` require Docker PG/MySQL/MariaDB fixtures.
- Unit validation via `tests/database-ide.test.ts` if schema/store logic changed.
- Run typecheck/lint; report `BLOCKED` if fixtures unavailable.

## Common Mistakes

- Treating `activeTransactionId` as persisted state or clearing it only on success while leaving server tx active.
- Using pooled connection for transaction queries instead of pinned client.
- Forgetting to clear cleanup timer, causing later rollback on already-released client.
- Allowing commit/rollback without verifying session ownership.
- Assuming MariaDB/MySQL transaction timeout behavior matches PostgreSQL.

## Completion Checklist

- [ ] Pinned client lifecycle correct (acquire/commit/rollback/release/delete).
- [ ] Session and connection ownership checks intact.
- [ ] Auto-rollback timer cleared/behaves; runtime-only store state respected.
- [ ] UI reflects transaction state; errors surfaced.
- [ ] Tests/checks run or blocked status recorded.

## Related Instructions

- [`../instructions/transactions-and-cancellation.md`](../../instructions/transactions-and-cancellation.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../project/database-layer.md`](../../project/database-layer.md)
