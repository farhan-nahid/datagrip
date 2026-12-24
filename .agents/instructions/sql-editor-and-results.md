# SQL Editor and Results

Reference: [`../project/ui-architecture.md`](../project/ui-architecture.md), [`../project/architecture.md`](../project/architecture.md).

## Editor (`components/sql-editor/`)

- `editor.tsx` dynamically imports `@monaco-editor/react` with `ssr: false`. Keep it client-only; do not add a top-level static import.
- Monaco options come from `usePreferencesStore`: font size/family, tab size, word wrap, minimap, line numbers, mouse wheel zoom. Theme comes from `APP_THEMES[prefs.theme].monaco`; theme definitions live in `constants/themes.ts`.
- Completion provider uses `SQL_KEYWORDS` plus catalog table/column names from `useConnectionStore`; update there if adding schema-aware completion.
- Editor commands: Ctrl+Enter run selection/statement, Ctrl+Shift+Enter run all, Ctrl+Alt+L format, Ctrl+S `saveActiveTab` (local clean-mark + toast only; no disk write).
- Tabs are managed in `stores/editor-store.ts` (`tabs`, `activeTabId`). Console/table tabs only; `"ddl"` tab type is unused. Dirty state set on content edits; persisted tabs strip result/plan.
- `editor-toolbar.tsx` exposes Run, Stop, Explain, Explain Analyze, Format, Tx mode, Commit/Rollback, font size controls, connection/schema indicator. Preserve accessible tooltips/titles used by tests (e.g., "Increase Editor Font Size").

## Query Execution Flow

1. `editor-store.runQuery(sqlOverride?, mode?)`:
   - Requires `activeConnectionId`/matching connected tabs; otherwise appends a warning `MessageEntry` and returns (no fetch).
   - Determine SQL: override or selection passed from editor; explain mode wraps SQL only if trimmed SQL does not already start with `EXPLAIN`, using PostgreSQL `EXPLAIN (FORMAT JSON)` / `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` and MySQL/MariaDB `EXPLAIN FORMAT=JSON` / `EXPLAIN ANALYZE`.
   - In manual transaction mode, starts a transaction (`/api/db/transaction` begin) if none active; sends `transactionId`.
   - Creates `executionId`, `AbortController`, POSTs `/api/db/query` with `{ connectionId, database, schema, sql, executionId, transactionId?, timeoutMs }` (`timeoutMs` from preferences, default 15000).
   - Handles result: on explain modes parses JSON with `parseExplainRows` and sets `activeExplainPlan`; otherwise builds `QueryResult` and attaches to active tab; appends `OutputLogEntry` and `QueryHistoryItem`; sets messages/output; updates `isExecuting`.
   - Infers `schema`/`tableName` from a simple `FROM` regex when not given tab schema; understand this is not a SQL parser.
2. `editor-store.stopExecution` aborts the client fetch and POSTs `/api/db/query/cancel` `{ executionId }`; server cancels backend query. Preserve `executionId` and `cancelled` handling.
3. `Explain Analyze` must stay behind a confirmation dialog warning it executes the query (currently in `editor-toolbar.tsx`). Do not bypass.

## Results (`components/results/`)

- Tabs: `Results`, `Output`, `Services`, `Query Plan`, `Messages` controlled by `workspace-store.activeBottomTab`.
- `data-grid.tsx` uses `@tanstack/react-table/legacy` (`useLegacyTable`, `LegacyColumnDef`) — not the v9 modern API. Page size 50. Supports sorting/filtering/selection, staged cell edits, row add/delete, generated SQL preview, revert, and Apply Changes.
- Apply Changes POSTs operations to `/api/db/grid-edit` (`update` uses `pkValues` + `changes`; `insert` uses `values`; `delete` uses `pkValues`), max 500 ops. Updates/deletes require PKs server-side. After success re-runs original query and clears staged edits.
- Export uses `lib/export.ts` (`toCsv`, `toJson`, `toExcelHtml` producing `.xls` HTML table, `toTsv`, `downloadFile`). Exports displayed rows; copy uses TSV. Do not add server export endpoints without need.
- `explain-plan-view.tsx` renders plan tree; parser in `lib/database/explain-parser.ts`.

## Safety / UX Rules

- Never execute EXPLAIN ANALYZE without warning; never auto-format in a way that changes SQL semantics beyond `sql-formatter` (falls back on error).
- Keep `sql-formatter` dialect mapping in `lib/sql-formatter.ts` (`DatabaseEngine` → dialect).
- Loading/error states must be visible; do not leave `isExecuting` stuck — ensure `finally` resets state and releases controller.
- Do not persist results/plans/logs in localStorage (`editor-store` partialize).
- Preserve test selectors/labels and editor shortcuts.

## Related

- [`../project/ui-architecture.md`](../project/ui-architecture.md)
- [`../project/database-safety.md`](../project/database-safety.md)
- [`transactions-and-cancellation.md`](./transactions-and-cancellation.md)
- [`import-export.md`](./import-export.md)
