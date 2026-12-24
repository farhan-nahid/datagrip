# Database Explorer and Dialogs

Reference: [`../project/ui-architecture.md`](../project/ui-architecture.md), [`../project/state-management.md`](../project/state-management.md), [`../standards/ui-ux-and-accessibility.md`](../standards/ui-ux-and-accessibility.md).

## Explorer (`components/database-explorer/explorer.tsx`)

- Tree structure: connections → databases → schemas → objects (tables, views, functions, procedures, sequences, types) → table columns. Lazy loading via store actions (`loadSchemas`, `loadSchemaObjects`, `loadTableColumns`, `refreshDatabases`).
- Empty state text "No database connections" with "Add Data Source" button; preserve for E2E.
- Toolbar buttons: search filter, add connection, refresh/sync, manage databases (`aria-label="Manage Databases"` required by E2E), collapse all. Keep accessible names/tooltips; icon-only buttons need aria-label.
- Double-click table opens a table tab (`openTableTab`); single click selects node in `explorer-store`; right-click opens `DatabaseContextMenu`.
- Hidden databases/visibility from Manage Databases affect local display only, never server drops.

## Context Menu (`context-menu/database-context-menu.tsx`)

- Node-specific menu (connection, database, schema, table, view, function, procedure, sequence, type, column).
- Real actions call existing store/workspace methods. Many items are placeholders (`toast.info`) or open generated SQL templates in a console; do not assume a menu item mutates the DB just by its label. Inspect source before wiring.
- Destructive items (drop/truncate/delete) require existing confirmation dialogs (`openConfirmDialog`, `openDropDatabaseDialog`) and must not be implemented as direct store calls.
- Keep `isPg`/engine branching when adding items; hide or disable actions not supported by MySQL where appropriate rather than sending invalid SQL.

## Dialogs

| Dialog | File | Notes |
| --- | --- | --- |
| Connection | `components/connections/connection-dialog.tsx` | react-hook-form + Zod resolver; ids `#conn-name`, `#conn-host`, `#conn-port`, `#conn-db`, `#conn-user`, `#conn-pass`; buttons include "Connect & Discover" and Test Connection. Live connect for PG/MySQL/MariaDB; other engines fall back to local metadata. Known React Compiler lint warning on `form.watch`. |
| Manage Databases | `database-explorer/dialogs/manage-databases-dialog.tsx` | TanStack `useQuery` key `["manage-databases", connId, includeTemplates]`; "Apply" persists visibility via `applySelectedDatabases` without drops. |
| Properties/Create/Rename/Confirm | `database-explorer/dialogs/explorer-dialogs.tsx` | Properties uses `useQuery` key `["object-properties", connectionId, object]`. Keep validation for names; destructive confirm uses `destructive` styling/label. |
| Drop Database | `.../drop-database-dialog.tsx` | Requires typing exact database name; blocks initial/maintenance database. Do not loosen. |
| Reconnect Password | `.../reconnect-password-dialog.tsx` | In-memory password only; calls `connectLiveServer`; text states passwords are not stored in browser storage. |
| Table Designer | `.../table-designer-dialog.tsx` | Builds quoted `CREATE TABLE` preview for PG/MySQL type lists; executes via `/api/db/query` after user action. Keep identifiers quoted and values/types safe. |
| Import Data | `.../import-data-dialog.tsx` | CSV parser is simple comma split (no full RFC 4180 quote handling) or JSON array; up to 500 inserts via `/api/db/grid-edit`. See [`import-export.md`](./import-export.md). |
| Schema Tools | `.../schema-tools-dialog.tsx` | `diagram` mode is loaded table/column cards only (no relationship lines); `compare` compares table names/column counts between two loaded schemas in current DB. Do not describe as full ER diagram/diff. |
| Settings | `components/settings/settings-dialog.tsx` | Appearance/Editor/Database/Workspace/General; Reset All Settings affects preferences only, not saved connections. |
| DDL | `components/shared/ddl-dialog.tsx` | Shows/copies DDL text. |

All dialogs are mounted globally in `AppShell` and controlled by `workspace-store` runtime dialog state. Re-mount keys are used for some dialogs; preserve when modifying.

## Rules

- Do not persist dialog open state; only layout/tool panel state is persisted in `workspace-store`.
- Use existing `components/ui/*` wrappers (`Dialog`, `AlertDialog`, `ContextMenu`, `DropdownMenu`, `Select`, `Tooltip`, `Switch`, `Checkbox`, `Button`, `Input`, `Label`, `Tabs`, `ScrollArea`); do not introduce new UI libraries.
- Use `lucide-react` for app icons; `@tabler/icons-react` only in existing UI primitives. Toasts via `sonner`.
- Dialogs that close on success should handle errors without closing and show sanitized error messages.
- Never bypass confirmation for destructive actions from menus/dialogs or keyboard shortcuts.

## Related

- [`ui-components-and-themes.md`](./ui-components-and-themes.md)
- [`metadata-and-ddl.md`](./metadata-and-ddl.md)
- [`skills/navigate-ide-shortcuts/SKILL.md`](../skills/navigate-ide-shortcuts/SKILL.md)
- [`skills/manage-databases/SKILL.md`](../skills/manage-databases/SKILL.md)
