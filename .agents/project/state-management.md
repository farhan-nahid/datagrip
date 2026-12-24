# State Management

The client uses five [Zustand](https://zustand.docs.pmnd.rs/) ^5.1.1 stores created with `persist` + `createJSONStorage(() => localStorage)`. They are the primary client state layer. [TanStack Query](https://tanstack.com/query) is mounted in `components/query-provider.tsx` and used with `useQuery` only in `components/database-explorer/dialogs/manage-databases-dialog.tsx` and `components/database-explorer/dialogs/explorer-dialogs.tsx`.

All localStorage keys are listed below. Do not rename a key or bump a version without updating/migrating persisted state.

## `datagrip-connections` — `stores/connection-store.ts`

**Persisted (`partialize`):**

- `connections`, transformed on save:
  - `password` is destructured out and never stored.
  - `status` is forced to `"disconnected"`.
  - `requiresPassword` becomes `Boolean(c.isLive)` so a connection that was live before reload prompts for the password.
  - `databases` is rebuilt from `selectedDatabases ?? existing database names` as shells with `schemas: []`, `schemasLoaded: false`, `isConnected: false`, no loaded metadata.
- `activeConnectionId`, `activeDatabase`, `activeSchema` (default `"public"`).
- `version: 1`, `migrate` returns defaults when persisted is not an object.

**Runtime-only:** `tableRows`, all loaded database/schema/table metadata and loading flags, live password, live status.

**Actions:** `setActiveConnection`, `setActiveSchema`, `toggleConnectionStatus`, `deactivateConnection`, `connectLiveServer`, `fetchAvailableDatabases`, `applySelectedDatabases`, `refreshDatabases`, `loadSchemas`, `loadSchemaObjects`, `loadTableColumns`, `toggleIncludeTemplates`, `toggleHideDatabase`, `addConnection`, `updateConnection`, `renameConnection`, `setConnectionColor`, `setIntrospectionLevel`, `duplicateConnection`, `deleteConnection`, `createDatabase`, `renameDatabase`, `dropDatabase`, `createSchema`, `renameSchema`, `dropSchema`, `createTable`, `renameTable`, `truncateTable`, `dropTable`, `renameColumn`, `dropColumn`, `updateTableCell`, `addTableRow`, `deleteTableRows`.

`addConnection`/`updateConnection` are the local fallback for engines without a backend adapter (SQLite, SQL Server, MongoDB) and for disconnected editing. DDL actions call `/api/db/objects` through a shared helper that checks `{ ok, error }` and throws on failure. All destructive calls are gated by UI dialogs, not by the store.

## `datagrip-editor` — `stores/editor-store.ts`

**Persisted (`partialize`):**

- `tabs`: each tab saved with `lastResult: undefined` and `explainPlan: undefined` (result payloads are not persisted).
- `activeTabId`, `transactionMode`, `history` limited to the first 100 items.
- `version: 1`; default uses `INITIAL_TABS` from `constants/mock-database.ts`.

**Runtime-only:** `isExecuting`, `activeTransactionId` (`string | null`), `pendingChangesCount`, `activeResult`, `activeExplainPlan`, `outputLogs`, `messages`.

**Actions:** tab operations (`setActiveTab`, `updateTabContent`, `updateCursorPosition`, `openNewConsole`, `openTableTab`, `closeTab`, `saveActiveTab`, `formatActiveTab`), transactions (`setTransactionMode`, `beginTransaction`, `commitTransaction`, `rollbackTransaction`), execution (`runQuery(sqlOverride?, mode?: "query" | "explain" | "explain_analyze")`, `stopExecution`), and `clearOutput`.

Key behaviors:

- `runQuery` requires an active connection and supporting database; otherwise it appends a warning message and returns without a fetch.
- Explain modes wrap SQL only if the trimmed SQL does not already start with `EXPLAIN`. PostgreSQL uses `EXPLAIN (FORMAT JSON)` / `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`; MySQL/MariaDB use `EXPLAIN FORMAT=JSON` / `EXPLAIN ANALYZE`.
- Each run creates an `executionId`, holds an `AbortController`, records the PostgreSQL/MariaDB backend PID/thread ID via the server, appends output log entries and history items, and updates the active tab's result.
- `stopExecution` aborts the client fetch and POSTs `/api/db/query/cancel` with the `executionId`.
- `saveActiveTab` is a local UI acknowledgement (marks tab clean, toast); it does not write a file to disk.
- Manual transactions call `/api/db/transaction`; commit/rollback clear `activeTransactionId`.

## `datagrip-explorer` — `stores/explorer-store.ts`

**Persisted:** `expandedIds: Record<string, boolean>`, `selectedNode: SelectedTreeNode | null`, `searchQuery`.
**Runtime-only:** `lastSyncedAt`.
**Actions:** `toggleNode`, `setExpanded`, `expandAllDefaults`, `collapseAll`, `setSelectedNode`, `setSearchQuery`, `markSynced`.

## `datagrip-preferences` — `stores/preferences-store.ts`

**Persisted:** every preference field (see table). No `partialize`; merge on migrate with `{ ...DEFAULT_PREFERENCES, ...persisted }`.

Defaults (verified in `DEFAULT_PREFERENCES`):

| Field | Default | Notes |
| --- | --- | --- |
| `theme` | `"dark"` | One of 10 `AppTheme` values in `constants/themes.ts`. |
| `uiFontSize` | `13` | Clamped 10–20 by setter. |
| `explorerFontSize` | `12` | Clamped 10–20. |
| `gridFontSize` | `12` | Clamped 10–20. |
| `compactMode` | `true` | Persisted; no runtime consumer found beyond settings UI. |
| `editorFontSize` | `13` | `FONT_SIZE_OPTIONS = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24]`. |
| `editorFontFamily` | `"JetBrains Mono, var(--font-mono), monospace"` | Passed to Monaco. |
| `tabSize` | `4` | Passed to Monaco. |
| `wordWrap` | `"off"` | `"off" \| "on"`. |
| `minimap` | `false` | Passed to Monaco. |
| `lineNumbers` | `"on"` | `"on" \| "off"`. |
| `mouseWheelZoom` | `true` | Passed to Monaco. |
| `showTemplatesByDefault` | `false` | No runtime consumer beyond settings/dialog state. |
| `autoIntrospection` | `true` | No runtime consumer found. |
| `queryTimeoutMs` | `15000` | Sent to `/api/db/query`; API accepts 500–300000. |
| `confirmBeforeDrop` | `true` | No runtime consumer found; destructive actions always confirm in UI. |
| `restoreSession` | `true` | No runtime consumer found. |
| `restoreEditorTabs` | `true` | No runtime consumer found. |

**Actions:** `setTheme`, `setEditorFontSize` (clamp 10–24), `increaseEditorFontSize`/`decreaseEditorFontSize`/`resetEditorFontSize` (step through `FONT_SIZE_OPTIONS`), `setUiFontSize`/`setExplorerFontSize`/`setGridFontSize` (clamp 10–20), `updatePreferences(patch)`, `resetAllPreferences()` (preferences only, not connections).

`ThemeSync` (`components/theme-sync.tsx`) subscribes to `theme` and sets CSS variables plus the `html` `dark` class; the Monaco theme is applied in `components/sql-editor/editor.tsx`. `resetAllPreferences` does not clear saved connections.

## `datagrip-workspace` — `stores/workspace-store.ts`

**Persisted (`partialize`):** `showExplorer`, `showResultsPanel`, `activeBottomTab` (`"results" | "output" | "services" | "plan" | "messages"`), `rightToolWindow` (`"structure" | "history" | "files" | "todo" | "terminal" | null`), `explorerWidthPct`, `editorHeightPct`, `rightPanelWidthPct`.

Defaults: `showExplorer: true`, `showResultsPanel: true`, `activeBottomTab: "results"`, `rightToolWindow: null`; panel defaults are explorer 20%, editor 54%, right panel 22%.

**Runtime-only (not persisted):** all dialog open states — `commandPaletteOpen`, `searchEverywhereOpen`, `settingsDialogOpen`, `connectionDialogOpen`, `editingConnectionId`, `ddlDialogState`, `propertiesDialog`, `createObjectDialog`, `renameObjectDialog`, `confirmDialog`, `manageDatabasesDialog`, `dropDatabaseDialog`, `reconnectDialog`, `tableDesignerDialog`, `importDataDialog`, `schemaToolsDialog`.

`setPanelLayout(patch)` clamps/stores percentages from `react-resizable-panels` events in `app-shell.tsx`. Use the `open*`/`close*` actions rather than mutating dialog objects directly.

## Persistence Rules

1. Never persist credentials, raw passwords, tokens, cookies, or real connection URLs containing secrets. Passwords are stripped in `connection-store`; do not weaken that. Note that `connectionUrl` is currently persisted as entered, so avoid adding secret material there and never seed real credentials in tests/docs.
2. Never persist query result rows, EXPLAIN payloads, or output logs (`editor-store` strips result/plan).
3. Persist server metadata only as empty shells; refetch after reconnect (`connection-store` rebuilds `databases`).
4. Any shape change requires bumping `version` and handling the old shape in `migrate`; otherwise stale localStorage breaks hydration.
5. Keep dialog state runtime-only unless there is a clear restore requirement.
6. After reload, persisted `status: "disconnected"` with `requiresPassword: true` requires the user to reconnect; do not auto-reconnect silently.
7. Stores are client-only (`"use client"` consumers); never import them from server route handlers or adapter code.
