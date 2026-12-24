# Standard: State and Persistence

Rules for Zustand stores and localStorage in this repo. Reference: [`../project/state-management.md`](../project/state-management.md).

## Store Keys and Versioning

Persisted keys (must not be renamed without migration + docs):
`datagrip-connections`, `datagrip-editor`, `datagrip-explorer`, `datagrip-preferences`, `datagrip-workspace`. Each currently uses `version: 1`, `createJSONStorage(() => localStorage)`, `partialize`, `migrate`.

- Any persisted shape change: bump `version`, update `migrate` to coerce/default safely, and handle existing localStorage without crashing. Never remove a key silently.
- `migrate` must handle non-object persisted values by returning valid defaults.

## What May Be Persisted

| Allowed | Not Allowed |
| --- | --- |
| Safe connection metadata: name, engine, host, port, database, username, SSL mode, color, status, requiresPassword, selectedDatabases, database shells (no schemas), active IDs | Passwords, tokens, cookies, raw secrets; avoid `connectionUrl` secret content (currently persisted as entered — caveat) |
| Editor tabs without `lastResult`/`explainPlan`, activeTabId, transactionMode, history ≤100 | Query result rows, explain payloads, output logs/messages, `activeTransactionId`, `isExecuting`, pending change counts |
| Explorer expandedIds, selectedNode, searchQuery | Loaded schemas/tables/columns or metadata payloads |
| Preferences fields listed in `DEFAULT_PREFERENCES` | Dialog open states, command palette/search open flags, ephemeral UI |
| Workspace visibility, layout percentages, activeBottomTab, rightToolWindow | Dialog states and their payloads |

Required transformations currently in source:
- `connection-store.partialize`: destructure out `password`, force `status: "disconnected"`, `requiresPassword: Boolean(c.isLive)`, rebuild `databases` from `selectedDatabases ?? existing names` with `schemas: []`, `schemasLoaded: false`, `isConnected: false`, basic owner/encoding fields.
- `editor-store.partialize`: map tabs with `lastResult: undefined`, `explainPlan: undefined`; `history.slice(0, 100)`.
- `explorer-store.partialize`: only `expandedIds`, `selectedNode`, `searchQuery`.
- `workspace-store.partialize`: only `showExplorer`, `showResultsPanel`, `activeBottomTab`, `rightToolWindow`, `explorerWidthPct`, `editorHeightPct`, `rightPanelWidthPct`.
- `preferences-store`: no partialize; migrate merges `{ ...DEFAULT_PREFERENCES, ...persisted }`; reset resets preferences only.

## Store Action Rules

- Server metadata mutations update local state only after API success; check `res.ok` + `{ ok, error }`; reset loading/error flags in `finally`.
- Do not eagerly load all schemas/objects; explorer is lazy and persisted DBs only have shells.
- `applySelectedDatabases`/`toggleHideDatabase` change local visibility only; never call DROP.
- Manual transaction `activeTransactionId` runtime-only; clear on commit/rollback/session reset.
- TanStack Query usage stays limited to `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`; otherwise use direct fetch in store actions.
- Unwired preferences (`compactMode`, `showTemplatesByDefault`, `autoIntrospection`, `confirmBeforeDrop`, `restoreSession`, `restoreEditorTabs`) must not be documented or relied on as active runtime behavior unless wired with tests/docs. Do not wire `confirmBeforeDrop` as a confirmation bypass (destructive confirmations remain mandatory).
- Store files are client-side; do not import into server routes/adapters.

## Verification

- Unit tests for store actions/persistence (`tests/database-ide.test.ts`).
- Inspect localStorage payload after changes to confirm passwords/results absent.
- Typecheck/lint; E2E reload persistence only when built app + PG fixture available; report statuses honestly.
