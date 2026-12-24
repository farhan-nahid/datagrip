---
name: design-table
description: Use the Table Designer and create-table flow to build and execute a quoted CREATE TABLE statement with engine-appropriate types, PK, nullability, unique, auto-increment, and defaults.
---

# Design Table

## Purpose

Describe how table creation works in the IDE: the table designer dialog, generated DDL preview, execution via `/api/db/query`, and adapter `createObject` paths, plus how to change it safely.

## When to Use

- Creating a new table interactively or via context menu/Create Object dialog.
- Modifying `table-designer-dialog.tsx`, `explorer-dialogs.tsx`, or PostgreSQL/MySQL `createObject` table handling.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md), [`../project/database-layer.md`](../../project/database-layer.md), [`../project/database-safety.md`](../../project/database-safety.md).
- `components/database-explorer/dialogs/table-designer-dialog.tsx`, `components/database-explorer/dialogs/explorer-dialogs.tsx`, `components/database-explorer/context-menu/database-context-menu.tsx`, `app/api/db/objects/route.ts`, `app/api/db/query/route.ts`, adapters `createObject`.

## Project Architecture

The table designer dialog is opened via `workspace-store.openTableDesigner({ connectionId, database, schema, tableName? })` (from context menu). It manages a column list (name, type from PG/MySQL type lists, nullable, primary key, auto-increment, unique, default), builds a quoted `CREATE TABLE` preview string, and after user action executes it through `/api/db/query` (not `/api/db/objects`) so it uses managed query execution. Alternatively `/api/db/objects` `create` with `kind: "table"` and optional columns passes to adapter `createObject` which builds `CREATE TABLE` with quoting. After creation, explorer metadata refresh/load and local store update (`createTable`) reflect new table.

## Step-by-Step Workflow

1. Select a connection/schema in explorer; trigger table designer from context menu (or Create Object dialog table path).
2. Enter table name and columns; choose engine-appropriate types (PG types vs MySQL types), check nullable/PK/unique/auto-increment/default as needed.
3. Review generated `CREATE TABLE` preview for quoted identifiers and valid syntax for the connected engine.
4. Execute explicitly; confirm DDL executes against the selected database/schema and refresh explorer to see new table.
5. For implementation changes: keep type lists per engine, quote identifiers consistently (`quotePgIdent`/`quoteMysqlIdent`), validate names/types, and decide/route consistently between preview SQL execution (`/api/db/query`) and adapter `createObject` (`/api/db/objects`). Do not duplicate conflicting logic silently.
6. Update tests/docs; run typecheck/lint/unit; integration with fixtures for adapter changes.

## Implementation Rules

- Quote table/schema/column identifiers in generated DDL; escape internal quote/backtick characters via existing helpers. Validate identifiers are plain names (no semicolons/qualified injection).
- Keep engine-specific type options and syntax (e.g., auto-increment `GENERATED ... IDENTITY`/`SERIAL` vs `AUTO_INCREMENT` as implemented; check current dialog before changing). Do not send MySQL types to PostgreSQL or vice versa.
- Handle primary key at table level vs column level according to generated SQL correctness; ensure at least one column and valid name before execute.
- Do not auto-execute DDL on dialog open/typing; require explicit button action. DDL is destructive-ish schema change: show clear action.
- Preserve existing dialog labels/test selectors if any; keep runtime dialog state in workspace-store.

## Security Considerations

- No unquoted interpolation of names/types/defaults into SQL. Defaults are tricky: validate/safely express per engine; never allow arbitrary SQL injection through default value fields.
- Execution goes through `/api/db/query`/`/api/db/objects` with CSRF, session-owned connection, Zod validation, and sanitized errors; do not add a bypass route.
- Schema changes affect real databases; show clear target database/schema in dialog and avoid hiding destructive effects.
- Do not expose server credentials/errors unsanitized.

## Testing Requirements

- Unit: if DDL builder is extracted/exported, add tests for quoting/defaults/engine differences.
- Integration: table creation/DDL via adapters against PG/MySQL/MariaDB fixtures where applicable; report `BLOCKED` without Docker.
- Typecheck/lint. Manual UI check or E2E if selectors impacted.

## Common Mistakes

- Failing to quote identifiers or allowing invalid/empty column definitions.
- Mixing engine syntax/type lists; assuming MySQL supports PG type names.
- Auto-executing DDL or losing preview confirmations.
- Using `/api/db/objects` and `/api/db/query` paths inconsistently when changing behavior so one path lacks safety checks.
- Forgetting to refresh explorer metadata after creation.

## Completion Checklist

- [ ] Table/column names validated and quoted per engine.
- [ ] Type/PK/nullable/unique/auto-increment/default syntax correct for engine.
- [ ] Explicit execution only through validated API path; session/CSRF intact.
- [ ] Refresh/metadata behavior verified; tests/docs updated.
- [ ] Checks run with recorded statuses.

## Related Instructions

- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../instructions/new-database-adapter.md`](../../instructions/new-database-adapter.md)
