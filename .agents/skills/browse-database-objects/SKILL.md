---
name: browse-database-objects
description: Explore connections, databases, schemas, tables, views, routines, sequences, types, and columns in the Database Explorer, including context-menu actions and properties/DDL inspection.
---

# Browse Database Objects

## Purpose

Cover the everyday explorer workflow in this IDE: expanding nodes, filtering, viewing properties/DDL, copying names, opening objects, and understanding which context-menu actions are real vs placeholder.

## When to Use

- Browsing a connected database or finding an object/column.
- Modifying `explorer.tsx`, `database-context-menu.tsx`, `explorer-dialogs.tsx`, or explorer store actions.

## Required Context

- [`../project/ui-architecture.md`](../../project/ui-architecture.md), [`../project/state-management.md`](../../project/state-management.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- `components/database-explorer/explorer.tsx`, `components/database-explorer/context-menu/database-context-menu.tsx`, `components/database-explorer/dialogs/explorer-dialogs.tsx`, `stores/connection-store.ts`, `stores/explorer-store.ts`, `stores/workspace-store.ts`.

## Project Architecture

`DatabaseExplorer` renders tree rows from `useConnectionStore.connections` and lazy loads metadata via store actions (`loadSchemas`, `loadSchemaObjects`, `loadTableColumns`). Selection is stored in `explorer-store` (`expandedIds`, `selectedNode`, `searchQuery`; persisted). Double-clicking a table opens a table tab via `editor-store.openTableTab`. Right-click opens `DatabaseContextMenu` tailored to node type; real actions call store/workspace actions (view properties via `/api/db/discover` `properties`, view DDL via `ddl` or stored `ddl`, copy name, refresh, manage databases, open console/table, create/rename/drop/truncate with confirmations). Properties dialog uses TanStack `useQuery` `["object-properties", connectionId, object]`. Some menu entries are placeholders (`toast.info`) or generate starter SQL in a new console rather than performing DB changes.

## Step-by-Step Workflow

1. Ensure connection is live; expand connection → database → schema to load lazily. Use filter box to narrow tree; collapse-all button resets expanded state.
2. Select a node to view structure/context; right-click for node-specific actions.
3. Use Properties/DDL to inspect metadata; copy qualified name/DDL for use in consoles.
4. Double-click table (or context action) to open table data in a tab; "Run SELECT *" opens console with starter SELECT.
5. For mutations (create/rename/drop/truncate), use confirmed dialogs; verify refresh after success.
6. For code changes: check whether a menu item is real or placeholder before altering; keep engine branching (`isPg`) for PG-only items; preserve accessible labels ("Manage Databases") and empty-state text.
7. Run typecheck/lint/unit; integration for adapter metadata changes; E2E if labels/flows change.

## Implementation Rules

- Keep lazy loading; do not fetch all schemas/objects eagerly. Handle loading and error states, clearing flags in both success/failure.
- Use `workspace-store` open actions for dialogs instead of local state that bypasses global mounts.
- Persist only `expandedIds`, `selectedNode`, `searchQuery` for explorer; no metadata payloads.
- Hidden databases/visibility from Manage Databases affects local tree only; do not mutate server.
- Placeholders must remain clearly non-destructive; don't turn a placeholder into a silent mutation without backend support/tests.

## Security Considerations

- Properties/DDL calls go through `/api/db/discover` with session-owned connection; preserve.
- Destructive context actions must keep confirmation dialogs (`openConfirmDialog`, `DropDatabaseDialog`) and maintenance DB guard.
- Do not display unsanitized errors or credentials; don't add raw SQL execution from menu templates without user pressing Run.
- Engine-unsupported menu items should not call APIs that will fail mysteriously; hide or surface clear errors.

## Testing Requirements

- Unit: store actions for metadata/visibility (`tests/database-ide.test.ts` pattern), any exported helpers.
- Integration: adapter discovery/properties/DDL against fixtures where changed; Docker services required.
- E2E selectors to preserve: "No database connections", "Add Data Source", "Manage Databases", tree node names. Report `NOT RUN`/`BLOCKED` if unavailable.
- Typecheck/lint required.

## Common Mistakes

- Assuming placeholder menu entries change DB state or that all items exist for MySQL.
- Forgetting lazy-loading flags causing infinite spinners.
- Persisting loaded metadata in localStorage.
- Calling `openPropertiesDialog`/DDL with wrong `DatabaseObjectRef` fields for a node type.
- Breaking E2E accessible names by removing labels/tooltips.

## Completion Checklist

- [ ] Tree lazy loading/filter/selection works and doesn't persist metadata.
- [ ] Context actions accurate to real vs placeholder; engine-branched.
- [ ] Destructive actions confirmed; session/API path preserved.
- [ ] Docs/tests updated; checks run with honest statuses.

## Related Instructions

- [`../instructions/database-explorer-and-dialogs.md`](../../instructions/database-explorer-and-dialogs.md)
- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/ui-components-and-themes.md`](../../instructions/ui-components-and-themes.md)
