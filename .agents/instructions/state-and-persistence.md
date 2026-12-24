# State and Persistence

Reference: [`../project/state-management.md`](../project/state-management.md), [`../standards/state-persistence.md`](../standards/state-persistence.md), skill [`../skills/maintain-zustand-state/SKILL.md`](../skills/maintain-zustand-state/SKILL.md).

## Stores and Keys

| Store | File | localStorage key |
| --- | --- | --- |
| Connections | `stores/connection-store.ts` | `datagrip-connections` |
| Editor | `stores/editor-store.ts` | `datagrip-editor` |
| Explorer | `stores/explorer-store.ts` | `datagrip-explorer` |
| Preferences | `stores/preferences-store.ts` | `datagrip-preferences` |
| Workspace | `stores/workspace-store.ts` | `datagrip-workspace` |

Each uses `persist(..., { name, version: 1, storage: createJSONStorage(() => localStorage), partialize, migrate })`.

## Rules When Editing Stores

1. Keep `partialize` minimal and safe:
   - `connection-store`: strip `password`, force `status: "disconnected"`, set `requiresPassword: Boolean(c.isLive)`, persist only database shells (`schemas: []`, `schemasLoaded: false`, `isConnected: false`) based on `selectedDatabases ?? existing names`. Do not persist loaded schemas/columns/results or secrets. `connectionUrl` is currently persisted as entered; treat carefully.
   - `editor-store`: strip `lastResult` and `explainPlan`; cap `history` at 100; keep `activeTransactionId`, `isExecuting`, logs, messages runtime-only.
   - `explorer-store`: only `expandedIds`, `selectedNode`, `searchQuery`; `lastSyncedAt` runtime.
   - `preferences-store`: full preferences persisted; `resetAllPreferences` must not reset connections.
   - `workspace-store`: only layout/visibility/tab fields; dialog states stay runtime-only.
2. If changing persisted shape, bump `version` and implement `migrate` to convert/fallback from previous shapes; current `migrate` functions return defaults on non-object and otherwise coerce/merge. Do not rename keys without migration and docs update.
3. Keep server API calls inside store actions or existing components with consistent error handling: check `res.ok` and `{ ok, error }`, throw/toast meaningful errors, never swallow.
4. Client-side live connection flow: `connectLiveServer` must be called with the password in memory; server registers config in session memory. Do not store password in Zustand state that gets persisted; password field is stripped on save but avoid persisting it in other fields.
5. Optimistic metadata updates (create/rename/drop schema/table/column, hide database) must mirror server changes only after API success; on failure do not mutate local state. Destructive calls remain confirmation-gated by UI.
6. TanStack Query is not the general data layer; only `manage-databases-dialog.tsx` and `explorer-dialogs.tsx` use `useQuery` (provider in `components/query-provider.tsx`). Do not mix patterns unnecessarily.
7. Unwired preferences (`compactMode`, `showTemplatesByDefault`, `autoIntrospection`, `confirmBeforeDrop`, `restoreSession`, `restoreEditorTabs`) are stored/displayed only; do not document them as active behavior. Wiring one requires changing the consuming code and tests/docs.

## Testing Persistence

Unit tests can import stores in jsdom; use fresh store state/localStorage per test as needed. A persistence change should verify that sensitive fields are absent from serialized localStorage and that reload/rehydration restores safe state (disconnected live connections with `requiresPassword: true`).

## Related

- [`../project/state-management.md`](../project/state-management.md)
- [`../skills/maintain-zustand-state/SKILL.md`](../skills/maintain-zustand-state/SKILL.md)
- [`database-safety.md`](./database-safety.md)
