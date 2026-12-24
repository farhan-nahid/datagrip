---
name: inspect-schema-tools
description: Use the Schema Tools dialog to review loaded table/column cards and compare two schemas, understanding its current diagram and comparison limitations.
---

# Inspect Schema Tools

## Purpose

Describe what `SchemaToolsDialog` actually does in this repo (card-grid diagram of loaded schema tables/columns and basic schema comparison), its limitations (no relationship graph/lines), and how to extend it safely.

## When to Use

- Opening schema diagram/compare from a schema context menu.
- Modifying `schema-tools-dialog.tsx` or adding schema visualization/compare behavior.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../project/known-gaps.md`](../../project/known-gaps.md), [`../project/data-model.md`](../../project/data-model.md), [`../project/database-safety.md`](../../project/database-safety.md).
- `components/database-explorer/dialogs/schema-tools-dialog.tsx`, `components/database-explorer/context-menu/database-context-menu.tsx` (`openSchemaToolsDialog`), `stores/workspace-store.ts`, `types/database.ts`.

## Project Architecture

`workspace-store.schemaToolsDialog` holds `{ open, mode: "diagram" | "compare", connectionId, database, schema }` and is opened from schema context menu (`openSchemaToolsDialog`). `SchemaToolsDialog` reads loaded metadata from `useConnectionStore` (no separate API call of its own): in `diagram` mode it renders a grid of cards for tables in the selected schema with columns and PK markers — there are no relationship lines/auto-layout. In `compare` mode it lets the user pick two loaded schemas in the current database and compares table names and column counts (not full column types/DDL diff). Nothing is persisted; dialog state is runtime-only.

## Step-by-Step Workflow

1. Connect and expand the schema(es) so metadata (tables/columns) is loaded in the store.
2. Right-click schema → Schema Tools/Diagram/Compare; choose mode via dialog (or context menu action).
3. Review cards/comparison; use search/filter if provided; identify missing metadata caused by lazy loading before assuming empty schema.
4. For changes: fetch via existing store metadata or `/api/db/discover` actions with session/validation; keep limitations honest and update docs/gaps.
5. If implementing relationship lines/graph layout, it requires actual FK metadata/fetching because `getTableDetails` currently returns empty FKs for PG and columns only for MySQL; plan backend work + tests rather than fabricating lines.
6. Run typecheck/lint/unit; E2E/manual if UI changes.

## Implementation Rules

- Do not describe or label cards as a relationship graph unless relationships are actually fetched/rendered.
- Compare mode operates on loaded schemas in current database; state this scope in UI/docs. If adding cross-database or type-level diff, implement backend/data support and tests.
- Keep dialog state runtime-only in workspace-store; don't persist schema metadata in localStorage.
- Use existing UI primitives and tokens; avoid new graph/layout dependencies without explicit approval.
- Keep schema/table/column names displayed as plain text (no `dangerouslySetInnerHTML`).

## Security Considerations

- Metadata comes from session-owned discovery; do not add unauthenticated fetch endpoints or bypass Zod/session checks.
- Don't render untrusted names as HTML; avoid injection via DDL/comments.
- No writes occur here; if adding actions (e.g., create index), require confirmation and use safe API paths, not raw SQL concatenation.

## Testing Requirements

- Unit: extract/test compare/diagram helper functions if added.
- Integration/E2E: only if backend metadata/fetch behavior changes; Docker fixtures needed for integration; report statuses honestly.
- Typecheck/lint required.

## Common Mistakes

- Promising ER diagram relationship lines when only card grid exists.
- Assuming table metadata is loaded before opening dialog (lazy loading).
- Claiming full diff (types/indexes/constraints) when compare only checks table names/column counts.
- Persisting dialog mode/schema metadata or adding direct adapter calls from client.
- Adding a graph library without task approval.

## Completion Checklist

- [ ] Metadata loaded or loading path clear; no false empty states.
- [ ] Diagram/compare behavior accurately matches source/docs.
- [ ] Runtime-only state and safe rendering.
- [ ] Checks run with recorded statuses; gaps documented.

## Related Instructions

- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/database-explorer-and-dialogs.md`](../../instructions/database-explorer-and-dialogs.md)
- [`../project/known-gaps.md`](../../project/known-gaps.md)
