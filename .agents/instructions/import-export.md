# Import and Export

Reference: [`../project/ui-architecture.md`](../project/ui-architecture.md), [`../project/api-contracts.md`](../project/api-contracts.md), [`../project/database-safety.md`](../project/database-safety.md).

## Export (`lib/export.ts`, `components/results/data-grid.tsx`)

- `DataGrid` Export dropdown exports the currently displayed rows (`displayRows`, respecting grid state), not the full result automatically:
  - `toCsv({ ...result, rows: displayRows })` → `query_result.csv` (`text/csv`).
  - `toJson(...)` → `query_result.json` (`application/json`).
  - `toExcelHtml(...)` → `.xls` HTML table (`application/vnd.ms-excel` style utility) — Excel-compatible HTML, not a real XLSX binary.
  - Copy rows as TSV via `toTsv` (used for clipboard).
- `downloadFile(content, filename, mime)` creates a Blob/URL and triggers a browser download. All client-side; no server export endpoints exist.
- Changing export formats: keep escaping correct for CSV/TSV/JSON/HTML, avoid injecting unescaped HTML from cell values into Excel HTML (escape `<`, `>`, `&`, quotes), and keep filenames/tests/docs aligned. `CellValue` can be string/number/boolean/null.

## Import (`components/database-explorer/dialogs/import-data-dialog.tsx`)

- Opened via context menu `openImportDataDialog({ connectionId, database, schema, tableName, format })` with `format: "csv" | "json"`.
- Accepts pasted or uploaded file content, previews parsed rows, and sends up to 500 `insert` operations to `POST /api/db/grid-edit`.
- CSV parsing is a **simple comma split** (no full RFC 4180 quoted comma/newline quoting). JSON expects an array of row objects.
- Grid-edit route validates table/columns against live metadata, quotes identifiers, parameterizes values, and wraps inserts in a transaction (`BEGIN`/`COMMIT` with rollback on error). Max 500 operations enforced by Zod schema.
- Imports are destructive data changes: keep explicit user preview/confirmation and error reporting; do not auto-import on file drop/paste without user action. Do not bypass `grid-edit` to build raw `INSERT` SQL strings.
- If improving CSV parsing, implement proper quoted-field handling with tests and document behavior; do not assume the current parser handles it.

## Editing in Grid (`data-grid.tsx`)

- Staged inline edits/adds/deletes are previewed as SQL; Apply sends `/api/db/grid-edit` and on success re-runs the original query. Updates/deletes require primary key columns (client and server enforce); inserts do not.
- Unknown columns in operations are filtered against live columns server-side. Keep staging client-side until Apply; do not send per-keystroke requests.
- `updateTableCell`/`addTableRow`/`deleteTableRows` in `connection-store` also exist for local table state in store, distinct from DataGrid staged edits.

## Safety Rules

- Never construct raw INSERT/UPDATE/DELETE SQL in the dialog for user data; rely on `/api/db/grid-edit` parameterization and quoting.
- Preserve 500-row cap and transaction atomicity. Do not raise limits silently; if needed, update Zod schema, tests, and docs.
- Show parse errors and server errors via toast/messages; partial failure should roll back the transaction and not look like success.
- Do not claim XLSX support (`.xls` is HTML table export) or full CSV RFC compliance.

## Testing

Add unit tests for format helpers in `lib/export.ts` if changed (escaping, headers). Route/grid-edit transaction behavior is covered by integration tests when fixtures are available; report actual statuses.

## Related

- [`sql-editor-and-results.md`](./sql-editor-and-results.md)
- [`database-explorer-and-dialogs.md`](./database-explorer-and-dialogs.md)
- [`../skills/import-export-data/SKILL.md`](../skills/import-export-data/SKILL.md)
