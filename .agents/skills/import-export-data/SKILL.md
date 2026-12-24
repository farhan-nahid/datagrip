---
name: import-export-data
description: Import CSV/JSON rows into a table via the Import Data dialog and grid-edit API, and export/copy query results as CSV, JSON, XLS HTML, or TSV.
---

# Import and Export Data

## Purpose

Explain the import/export features in this repo, their formats and limitations (simple CSV split, 500-row cap, HTML `.xls` not XLSX), and how to modify them safely.

## When to Use

- Importing pasted/uploaded CSV or JSON into a table, or exporting/copying result rows.
- Modifying `import-data-dialog.tsx`, `lib/export.ts`, `data-grid.tsx` export/copy, or grid-edit insert behavior.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- `components/database-explorer/dialogs/import-data-dialog.tsx`, `components/results/data-grid.tsx`, `lib/export.ts`, `app/api/db/grid-edit/route.ts`.

## Project Architecture

Import: opened via workspace-store `openImportDataDialog({ connectionId, database, schema, tableName, format })` (context menu); dialog accepts pasted or uploaded content, parses CSV (simple comma split, no full quote handling) or JSON array of row objects, previews rows, and POSTs up to 500 `{ type: "insert", values }` operations to `/api/db/grid-edit`. The route validates session/table/columns, parameterizes values, quotes identifiers, and runs inserts inside a transaction, then the dialog refreshes/targets table data.

Export: `DataGrid` display rows export via `lib/export.ts`: `toCsv` (`.csv`, text/csv), `toJson` (`.json`, application/json), `toExcelHtml` (`.xls` HTML table, Excel-compatible HTML), and copy via `toTsv` clipboard; `downloadFile` triggers browser download. All client-side; no export server route.

## Step-by-Step Workflow

1. Import: right-click target table → Import Data; choose CSV or JSON format matching dialog state.
2. Paste/upload content; inspect preview; fix parse errors; confirm target connection/database/schema/table.
3. Run import; verify toast/success and that table refreshed; errors roll back and surface sanitized message.
4. Export: run/select query or open table; use DataGrid Export menu for CSV/JSON/XLS or copy TSV; verify file contents use currently displayed rows.
5. For changes: preserve 500-op cap, transaction via grid-edit, parameterized inserts, quoted identifiers; update format helpers with escaping tests; update docs and selectors if any.
6. Run typecheck/lint/unit; integration for grid-edit DB changes; E2E if UI flow affected.

## Implementation Rules

- Keep imports going through `/api/db/grid-edit`; do not build raw INSERT strings in dialog or add a less-safe endpoint.
- Enforce 1–500 operations (`gridEditRequestSchema` max 500); if raising, change schema + tests + docs deliberately.
- CSV parser is simple comma split; if upgrading to RFC 4180, handle quoted fields/newlines/escaped quotes and add tests; don't claim full CSV support now.
- JSON import expects array of row objects matching columns; validate column/value shape server-side.
- Export must escape CSV/TSV/JSON/HTML properly (escape HTML entities for `.xls` cells to avoid markup injection). `toExcelHtml` is HTML `.xls`, not real XLSX.

## Security Considerations

- Never interpolate imported values into SQL; rely on grid-edit parameterization and identifier quoting/validation.
- Import is a mutating operation: require explicit user action after preview; no auto-upload/import.
- Handles passwords? no — but don't accidentally include credentials in exported data or logs.
- Preserve CSRF/session/Zod/sanitization on grid-edit; session ownership on table target.
- Be careful with spreadsheet formula injection when exporting untrusted values (consider/mention if changing CSV/XLS export behavior; tests should cover escaping).

## Testing Requirements

- Unit: add format helper tests if changing `lib/export.ts` (escaping, delimiters, empty values).
- Integration: grid-edit inserts/transactions with Docker fixtures if changing import path; report `BLOCKED` without services.
- Typecheck/lint; manual/E2E when dialog/grid labels change.

## Common Mistakes

- Assuming CSV quotes/newlines work with the simple parser.
- Sending >500 rows or per-row requests instead of a batch.
- Writing raw INSERT SQL in dialog.
- Calling `.xls` export XLSX or forgetting HTML escaping.
- Exporting all rows while UI displays filtered/display rows unintentionally mismatch (verify `displayRows` behavior before changing).
- Swallowing parse/import errors and closing dialog as success.

## Completion Checklist

- [ ] Import parses/previews and uses grid-edit transaction with ≤500 inserts.
- [ ] Values parameterized, identifiers quoted/validated; errors shown/rollback.
- [ ] Export formats/escaping correct for displayed rows; copy works.
- [ ] Docs/limitations accurate; checks run with recorded statuses.

## Related Instructions

- [`../instructions/import-export.md`](../../instructions/import-export.md)
- [`../edit-table-data/SKILL.md`](../edit-table-data/SKILL.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../project/known-gaps.md`](../../project/known-gaps.md)
