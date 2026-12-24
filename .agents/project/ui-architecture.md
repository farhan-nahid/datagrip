# UI Architecture

The UI is a dense desktop-IDE-style shell rendered entirely on the client (`app/page.tsx` → `components/layout/app-shell.tsx`), using shadcn `base-mira` primitives, Tailwind v4, `lucide-react` icons, and `@base-ui/react` behaviors.

## Root and Providers

- `app/layout.tsx`: loads `Inter` (`--font-sans`) and `JetBrains_Mono` (`--font-mono`) via `next/font/google`, sets `html` class `dark antialiased`, wraps children in `ThemeProvider` (next-themes, default dark, class attribute, system disabled) → `QueryProvider` → `TooltipProvider` → `Toaster` (sonner, bottom-right, richColors). Body is `h-screen w-screen overflow-hidden`.
- `app/page.tsx`: renders `AppShell`.
- `components/theme-sync.tsx`: applies `usePreferencesStore` theme to CSS variables and `html` dark class; this, not `next-themes`, drives the 10 app themes.
- `components/query-provider.tsx`: `QueryClient` with `staleTime: 30_000`, `refetchOnWindowFocus: false`.

## Shell Layout (`components/layout/app-shell.tsx`)

`react-resizable-panels` (`Group`, `Panel`, `Separator`):

- Left rail (`LeftToolRail`): toggles Database Explorer, jumps to Services bottom tab, toggles Results panel.
- Explorer panel id `"explorer"` (20% default, min 200px, max 40%) when `showExplorer`.
- Center vertical group:
  - Editor panel id `"sql-editor"` (default `editorHeightPct` 54%, min 150px) containing `SqlEditorWorkspace`.
  - Results panel id `"results-panel"` (default remainder, min 140px) when `showResultsPanel`.
- Right tool panel id `"right-tool"` (22% default, min 220px, max 40%) when `rightToolWindow` is open; toggled from `RightToolRail` (Structure, History, Files, TODO, Terminal).
- Right rail (`RightToolRail`) sits at far right.
- `StatusBar` bottom.
- Global dialogs/components mounted once at the end: `ThemeSync`, `ConnectionDialog`, `GlobalCommandPalette`, `DdlDialog`, `ExplorerDialogs`, `SettingsDialog`, `ManageDatabasesDialog`, `DropDatabaseDialog`, `ReconnectPasswordDialog`, `TableDesignerDialog`, `ImportDataDialog`, `SchemaToolsDialog`.
- Several dialogs use `key` props based on open state/selection to force clean re-mount (e.g., `manage-db-${open}-${connectionId}`).

Global shortcuts registered in `AppShell` keydown (Ctrl/Meta):

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+P | Open Command Palette (`setCommandPaletteOpen(true)`) |
| Ctrl+Shift+A | Open Search Everywhere (`setSearchEverywhereOpen(true)`) |
| Ctrl+N | New SQL console (`openNewConsole()`) |
| Ctrl+E | Toggle Files right tool window |
| Ctrl+S | Save active tab (`saveActiveTab()` + toast "Console saved") |

## Top Navbar (`components/layout/top-navbar.tsx`)

Contains app menus (File/Edit/View/Database/Run/Window/Help style; unimplemented entries fall through to `toast.info(`${menu} → ${action}`)`), connection and schema selectors, Run/Stop buttons, transaction mode + Commit/Rollback controls, Search Everywhere and Command Palette triggers, theme selector with the 10 themes, Settings opener, and profile menu.

## SQL Editor (`components/sql-editor/`)

- `editor.tsx`: `SqlEditorWorkspace` composes `EditorToolbar`, `EditorTabs`, and Monaco. `@monaco-editor/react` is imported with `next/dynamic` and `ssr: false`.
- Monaco setup: SQL language, theme from `APP_THEMES[preferences.theme].monaco`, options from preferences (`editorFontSize`, `editorFontFamily`, `tabSize`, `wordWrap`, `minimap`, `lineNumbers`, `mouseWheelZoom`). Completion provider registers SQL keywords plus loaded catalog table/column names. Editor actions: Ctrl+Enter run selection/statement, Ctrl+Shift+Enter run all, Ctrl+Alt+L format, Ctrl+S save. Cursor position is written to the active tab store.
- `editor-toolbar.tsx`: Run selection/statement, Stop (while executing), Explain, Explain Analyze (shows confirmation dialog warning it executes SQL before `runQuery(undefined, "explain_analyze")`), Format, Tx Auto/Manual toggle, Commit/Rollback, font size decrease/increase/reset with tooltips, connection/schema indicator.
- `editor-tabs.tsx`: console and table tabs, dirty dot indicator, close button only when more than one tab, new-console button.
- `constants/mock-database.ts`: `DEFAULT_CONSOLE_SQL` and `INITIAL_TABS` seed the initial workspace.

## Results (`components/results/`)

- `results-panel.tsx`: bottom tab set from `useWorkspaceStore.activeBottomTab`: `Results`, `Output`, `Services`, `Query Plan`, `Messages`. Results tab badges `activeResult.rowCount`; shows connection prompt when disconnected; renders `DataGrid` or `ExplainPlanView`.
- `data-grid.tsx`: uses `@tanstack/react-table/legacy` (`useLegacyTable`, `LegacyColumnDef`) with row models core/filtered/sorted/pagination, page size 50; global filter, sort, row selection, inline editing into staged edit state, row add/delete staging, SQL preview, Apply Changes (POST `/api/db/grid-edit` then re-runs the query), revert. Export dropdown exports displayed rows as CSV (`toCsv`), JSON (`toJson`), XLS HTML table (`toExcelHtml`), and copies rows as TSV (`toTsv`); `lib/export.ts` provides `downloadFile`. Shows PK markers based on column primary-key metadata.
- `explain-plan-view.tsx`: renders plan tree with node properties panel (costs, rows, actual time/rows/loops, filter, index).

## Database Explorer (`components/database-explorer/`)

- `explorer.tsx`: header with search filter, add connection, refresh, manage databases, collapse; empty state "No database connections" with "Add Data Source" button; tree of connections → databases → schemas → tables and other objects; lazy loads via store actions; displays loading indicators; double-click table calls `openTableTab`; selection updates explorer store; node context menus via `DatabaseContextMenu`. Shows database/schema visibility and templates toggle from context menus.
- `context-menu/database-context-menu.tsx`: node-type-specific menus (connection/database/schema/table/view/function/procedure/sequence/type/column). Real actions call store/workspace actions (refresh/sync, properties, manage databases, open table, view DDL, copy qualified name, create/rename/drop/truncate with confirmations, hide database, color, duplicate, test connection, drop database, remove data source, table designer, import data, schema tools). Many other entries are placeholders or open generated DDL templates in a new console (labeled by source as future features); do not assume they mutate the database.

## Dialogs and Features

- `components/connections/connection-dialog.tsx`: react-hook-form + Zod (`zodResolver`) form; fields ids `#conn-name`, `#conn-host`, `#conn-port`, `#conn-db`, `#conn-user`, `#conn-pass`; engine, SSL mode, color, connection URL; buttons include "Connect & Discover" and Test Connection; react-hook-form `watch` triggers a React Compiler lint warning at line ~194.
- `components/connections` only contains this dialog; connection editing for live engines calls connect/test routes.
- `components/database-explorer/dialogs/manage-databases-dialog.tsx`: TanStack `useQuery` with key `["manage-databases", connId, includeTemplates]`; checkbox list, Refresh, Apply persists visible database selection via `applySelectedDatabases` without dropping anything.
- `explorer-dialogs.tsx`: renders `PropertiesDialog` (TanStack `useQuery` key `["object-properties", connectionId, object]` calling `/api/db/discover` `properties`), create object dialog (database/schema/table form; table path can open table designer), rename dialog, generic confirm dialog.
- `drop-database-dialog.tsx`: typed database-name confirmation, blocks initial/maintenance database, calls `dropDatabase`.
- `reconnect-password-dialog.tsx`: asks password in memory, calls `connectLiveServer`; text states passwords are not stored in browser storage.
- `table-designer-dialog.tsx`: column list with type options for PG/MySQL, nullability, PK, auto-increment, unique, default; builds quoted `CREATE TABLE` preview; executes via `/api/db/query` after user action.
- `import-data-dialog.tsx`: CSV (simple comma split, no full quoting parser) or JSON array input/paste/file upload, preview, up to 500 inserts via `/api/db/grid-edit`.
- `schema-tools-dialog.tsx`: `diagram` mode renders card grid of loaded schema tables/columns with PK markers (no relationship lines/graph layout); `compare` mode compares table names and column counts between two loaded schemas in the same database.
- `components/settings/settings-dialog.tsx`: sections Appearance, Editor, Database, Workspace, General; theme picker, font sizes, editor options, query timeout, checkboxes for all preference fields, Reset All Settings (preferences only).
- `components/command-palette/command-palette.tsx`: `cmdk` component used for both Command Palette and Search Everywhere; actions run SQL/format/new console/new connection/toggles/history/settings/themes; object search navigates loaded tables/columns.
- `components/tool-windows/right-tool-panel.tsx`: Structure (selected table columns/indexes/FKs/DDL + View DDL), History (search, re-run, open in console), Files (tabs/consoles), TODO (scans open SQL consoles for `-- TODO:`/`FIXME:`), SQL Terminal (`help`, `clear`, otherwise sends input to `runQuery`).
- `components/shared/ddl-dialog.tsx`: syntax-styled DDL text and copy; `db-icon.tsx`: `EngineIcon`/`DbObjectIcon` mapping.

## Status Bar (`components/layout/status-bar.tsx`)

Shows connection/database/schema/tab breadcrumbs, execution/result status, `Ln`/`Col`, `UTF-8`, `LF`, `4 spaces`, and current theme label.

## Styling and Theming

- `app/globals.css`: Tailwind v4 `@import "tailwindcss"`, shadcn import, `@theme inline`, IDE CSS variables.
- `constants/themes.ts`: `AppTheme` = `dark | light | dracula | nord | one-dark | github-dark | github-light | monokai | solarized-dark | solarized-light`. Each `ThemeDefinition` has `id`, `label`, `isDark`, `cssVars` (background, foreground, card, popover, muted, mutedForeground, border, ideSurface, idePanel, ideHover, ideSelection, ideBorder, ideAccent), `monaco` token colors. `APP_THEMES` record and `THEME_LIST` export.
- Add a theme by extending `AppTheme`, adding `APP_THEMES` entry with all fields, and ensuring settings/theme selector picks it up via `THEME_LIST`. Keep CSS vars and Monaco tokens in sync.

## Accessibility and Interaction Conventions

- Icon-only buttons must have `aria-label` and/or tooltip; E2E regression fixed a missing `aria-label="Manage Databases"` on the explorer toolbar.
- Preserve stable labels/selectors used in tests: "No database connections", "Add Data Source", "New Data Source Connection", form ids, "Connect & Discover", "Manage Databases", "Apply", tooltip/title "Increase Editor Font Size", "Select Theme", theme label "Dracula".
- Prefer existing `components/ui/*` wrappers over raw primitives; use `toast` from `sonner` for feedback; do not silently swallow errors.
