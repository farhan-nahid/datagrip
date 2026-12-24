---
name: run-sql-query
description: Execute SQL from the DataGrip IDE editor safely using the query API, Monaco shortcuts, execution manager, and results grid.
---

# Run SQL Query

## Purpose

Guide an agent or user through executing SQL against a connected PostgreSQL or MySQL/MariaDB data source in this app, from editor input through `/api/db/query` to Results/Output/Messages handling, without bypassing safety checks.

## When to Use

- Running ad-hoc SQL, testing queries, or modifying the editor execution flow.
- Debugging why a query does not execute, returns unexpected results, or prompts for connection/password.

## Required Context

- [`../project/architecture.md`](../../project/architecture.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-layer.md`](../../project/database-layer.md), [`../project/database-safety.md`](../../project/database-safety.md).
- Active code: `components/sql-editor/editor.tsx`, `stores/editor-store.ts`, `app/api/db/query/route.ts`, `lib/database/execution-manager.ts`.

## Project Architecture

Monaco (`components/sql-editor/editor.tsx`) runs `runQuery` on `useEditorStore`; the store requires an active connection/database, wraps SQL for explain modes, generates an `executionId`, starts manual transactions if configured, and POSTs `{ connectionId, database, schema, sql, executionId, transactionId?, timeoutMs }` to `/api/db/query`. The route validates CSRF/session/Zod, confirms the session-owned config, and calls `executeManagedQuery` which acquires a bounded pool client/connection, applies timeout and PostgreSQL `search_path`, runs SQL, and returns `BackendQueryResult`. Results become `QueryResult` (or parsed explain plan) and render in `ResultsPanel` tabs (Results/Output/Services/Query Plan/Messages); history and output logs are appended.

## Step-by-Step Workflow

1. Confirm a live connection exists: active connection marked connected in `useConnectionStore` and `requiresPassword` handled via `ReconnectPasswordDialog` if needed.
2. Select engine-appropriate SQL (PostgreSQL vs MySQL/MariaDB syntax; remember MySQL `multipleStatements` is off).
3. Choose transaction mode: auto or manual (manual starts a pinned transaction via `/api/db/transaction`).
4. Trigger execution from editor toolbar Run or Ctrl+Enter (selection/statement) or Ctrl+Shift+Enter (all); Ctrl+Alt+L formats.
5. Observe Messages/Output/Results; errors come sanitized from API. Use Stop to cancel via `executionId` if long-running.
6. For programmatic changes, preserve `executionId`, `timeoutMs` bounds (500–300000; UI default 15000), error handling, and tab result/explain state updates; add tests per layer.
7. Verify: typecheck, lint, unit tests; integration tests with Docker fixtures if touching manager/API.

## Implementation Rules

- Keep query execution path via `/api/db/query` and `executeManagedQuery`; do not add direct driver calls in components/routes.
- Preserve `timeoutMs` numeric handling (`Math.floor`, bounds) and session ownership lookup.
- Do not merge `EXPLAIN ANALYZE` execution into normal run without warning dialog.
- `stopExecution` must abort fetch and call `/api/db/query/cancel` with matching `executionId`.
- Do not persist raw `QueryResult`/`ExplainPlanNode` (editor-store `partialize` strips them).

## Security Considerations

- Values in ad-hoc SQL are user-authored; when adding features that substitute values, always parameterize and quote identifiers. Never add a path that concatenates untrusted input into SQL.
- Preserve CSRF, 2 MB body cap, Zod SQL length max 500,000, host policy, session ownership, and `sanitizeDbError`.
- `EXPLAIN ANALYZE` executes statements — retain confirmation warning. Destructive SQL in console is user-driven; UI object mutations have separate confirmations.
- Do not expose credentials in output/logs/errors.

## Testing Requirements

- Unit: schema validation (`queryRequestSchema`), error sanitization (`tests/database-ide.test.ts`).
- Integration (Docker fixtures): query execution/timeouts/cancel/transactions in `tests/integration/db-integration.test.ts`. Report `BLOCKED` if services unavailable.
- Run `npm run typecheck`, `npm run lint`, relevant vitest command and record `PASS`/`FAIL`/`NOT RUN`/`BLOCKED`.

## Common Mistakes

- Editing SQL wrapping without respecting engine differences (PG `(ANALYZE, BUFFERS, FORMAT JSON)` vs MySQL `EXPLAIN FORMAT=JSON`).
- Forgetting `finally` cleanup of `isExecuting`/AbortController or deleting active query entry.
- Allowing query run without active connection check or ignoring transaction mode.
- Storing results in localStorage or assuming multiple MySQL statements work.
- Assuming MariaDB supports the MySQL `max_execution_time` setting.

## Completion Checklist

- [ ] Active connection + password state verified or handled.
- [ ] Engine-appropriate SQL/explain syntax used.
- [ ] Execution ID/timeout/cancel preserved and validated.
- [ ] Errors sanitized; no secrets logged or persisted.
- [ ] Typecheck/lint/tests run with honest statuses; docs updated if behavior changed.

## Related Instructions

- [`../instructions/sql-editor-and-results.md`](../../instructions/sql-editor-and-results.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../instructions/transactions-and-cancellation.md`](../../instructions/transactions-and-cancellation.md)
- [`../project/api-contracts.md`](../../project/api-contracts.md)
