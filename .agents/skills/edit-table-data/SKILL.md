---
name: edit-table-data
description: Stage, review, and apply table data edits in the DataGrid via /api/db/grid-edit with primary-key checks, parameterized SQL, and transactional writes.
---

# Edit Table Data

## Purpose

Guide the grid editing workflow (`components/results/data-grid.tsx` + `/api/db/grid-edit`): staging inserts/updates/deletes, SQL preview, PK requirements, transactional Apply, and safe modification of this path.

## When to Use

- Changing cell values/adding/deleting rows in the results grid, or debugging failed Apply operations.
- Modifying `data-grid.tsx`, `grid-edit/route.ts`, or grid-related store helpers.

## Required Context

- [`../project/api-contracts.md`](../../project/api-contracts.md) (`POST /api/db/grid-edit`), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/ui-architecture.md`](../../project/ui-architecture.md).
- `components/results/data-grid.tsx`, `app/api/db/grid-edit/route.ts`, `stores/editor-store.ts` (`activeResult`/re-run), `stores/connection-store.ts` (`tableRows` helpers), `lib/export.ts` for exports.

## Project Architecture

`DataGrid` uses `@tanstack/react-table/legacy` (`useLegacyTable`, `LegacyColumnDef`) with page size 50, filter/sort/selection, and staged edit state for updates/inserts/deletes. Applying sends `POST /api/db/grid-edit` `{ connectionId, database, schema, table, operations[] }` where each op is `update` (`pkValues`, `changes`), `insert` (`values`), or `delete` (`pkValues`), limited to 1–500 operations. The route validates CSRF/session/Zod, loads live columns via `adapter.getColumns`, rejects update/delete when table lacks primary key(s) (400), filters/validates column names, quotes identifiers with `quotePgIdent`/`quoteMysqlIdent`, parameterizes values (`$n` / `?`), and runs all operations in one transaction (`BEGIN`/`COMMIT`/`ROLLBACK`). On success the grid re-runs the original query to refresh results.

## Step-by-Step Workflow

1. Open a table (double-click in explorer) or run a query returning rows; ensure the result is editable (loaded from table and columns have PK metadata for updates/deletes).
2. Edit cells, add rows, or select rows to delete; staged changes are highlighted and counted.
3. Review generated SQL/preview in the dialog/panel; verify PK predicates present for updates/deletes.
4. Click Apply; on success grid refreshes via re-run; on error keep staged edits and show sanitized error toast.
5. Revert discards staged state. Unsaved staged changes should not be silently lost if switching context (avoid destructive behavior without prompt).
6. For implementation: preserve schema/route field bounds, PK check, column validation/filtering, quoting/parameterization, and transaction rollback. Add tests for new behavior.
7. Verify typecheck/lint/unit; integration tests with Docker fixtures for DB mutations; E2E if grid flow changes (requires built app/PG fixture).

## Implementation Rules

- Never build raw SQL strings in the client or concatenate values into SQL; the server owns parameterized statements.
- Updates/deletes require PK values from table column metadata; do not allow `WHERE`-less update/delete.
- Inserts do not require PKs (auto-increment/default columns may be omitted). Keep null/boolean/number/string handling via `CellValue` union.
- Keep max 500 operations per request; do not silently batch over limit without design/test.
- Keep `@tanstack/react-table/legacy` imports unless intentionally migrating with tests.
- Row/page/filter state: clarify whether edits apply to displayRows vs full result and preserve existing staging semantics.

## Security Considerations

- Grid-edit must remain session-scoped (`getConnectionConfig`), CSRF-protected, body-limited, Zod-bounded, and sanitized in errors.
- Identifier quoting for database/schema/table/columns is required; values must be placeholders. Do not interpolate `pkValues`/`changes` strings.
- Transaction atomicity: any failure rolls back all grid ops; do not release/commit partially.
- Destructive delete actions need clear user action (Apply) and confirmation context; no background mutation.
- Do not leak credentials/raw driver errors in toasts.

## Testing Requirements

- Integration tests for grid/CRUD transactions against PG/MySQL fixtures (existing integration covers CRUD paths; extend for grid-edit-specific cases if changing route).
- Unit tests for schema validation of grid operations (`tests/database-ide.test.ts` if exported).
- Typecheck/lint required. Report integration/E2E as `BLOCKED`/`NOT RUN` when services unavailable.

## Common Mistakes

- Allowing update/delete without PK columns or omitting PK in WHERE.
- Interpolating strings instead of parameterizing values; forgetting identifier quoting for schema/table/column names.
- Forgetting transaction rollback on partial batch failure.
- Assuming inserts require PK or that all tables have PKs.
- Persisting staged edits or results in localStorage.
- Importing non-legacy TanStack Table API (v9) by mistake.

## Completion Checklist

- [ ] PK requirement enforced client/server for update/delete.
- [ ] All identifiers validated/quoted; values parameterized.
- [ ] Batch transactional; limit ≤500 enforced.
- [ ] Staged edits/error behavior and query re-run verified.
- [ ] Checks/tests run with recorded statuses; docs updated if behavior changed.

## Related Instructions

- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../instructions/import-export.md`](../../instructions/import-export.md)
- [`../instructions/api-route-changes.md`](../../instructions/api-route-changes.md)
- [`../project/database-safety.md`](../../project/database-safety.md)
