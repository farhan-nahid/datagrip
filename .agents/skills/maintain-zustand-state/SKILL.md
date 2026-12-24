---
name: maintain-zustand-state
description: Modify Zustand stores and localStorage persistence safely in the DataGrip IDE, including partialize, version/migrate, runtime-only fields, and secret/result stripping.
---

# Maintain Zustand State

## Purpose

Guide changes to the five persisted Zustand stores (`connection`, `editor`, `explorer`, `preferences`, `workspace`), including persistence rules, safe defaults, migrations, and where TanStack Query is/isn't used.

## When to Use

- Adding/changing store state or actions, persistence keys/versions, or hydration behavior.
- Debugging stale localStorage, secrets accidentally persisted, or state after reload.

## Required Context

- [`../project/state-management.md`](../../project/state-management.md), [`../project/data-model.md`](../../project/data-model.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../standards/state-persistence.md`](../../standards/state-persistence.md).
- `stores/connection-store.ts`, `editor-store.ts`, `explorer-store.ts`, `preferences-store.ts`, `workspace-store.ts`.

## Project Architecture

Each store is created with `create<T>()(persist((set, get) => ({...}), { name, version, storage: createJSONStorage(() => localStorage), partialize, migrate }))` and keys `datagrip-connections`, `datagrip-editor`, `datagrip-explorer`, `datagrip-preferences`, `datagrip-workspace`. Persisted shapes:
- Connections: safe connection fields (password stripped, `status: "disconnected"`, `requiresPassword: Boolean(c.isLive)`), database shells from `selectedDatabases ?? names` with `schemas: []`, active IDs.
- Editor: tabs with `lastResult: undefined`, `explainPlan: undefined`, `activeTabId`, `transactionMode`, `history.slice(0,100)`; runtime `isExecuting`, `activeTransactionId`, results/logs/messages.
- Explorer: `expandedIds`, `selectedNode`, `searchQuery`; `lastSyncedAt` runtime.
- Preferences: all defaults persisted, merge migrate; setters clamp font sizes, step `FONT_SIZE_OPTIONS`, reset preferences only.
- Workspace: visibility/layout sizes/activeBottomTab/rightToolWindow; dialogs runtime.
TanStack Query provider is mounted but `useQuery` only in `manage-databases-dialog.tsx` and `explorer-dialogs.tsx`.

## Step-by-Step Workflow

1. Read the target store's interface, defaults, actions, and `partialize`/`migrate`; trace consumers with grep before renaming/changing fields.
2. Decide whether new field is persisted or runtime-only (default: runtime-only unless restore requirement). Keep secrets/results out of persisted state.
3. Implement actions with immutable updates, error handling on fetch (`res.ok` + `{ ok, error }`), and consistent loading flags reset in `finally`.
4. If persisted shape changes: bump `version`, update `migrate` to handle old/missing shape safely, and ensure existing localStorage doesn't crash hydration. Do not rename keys casually.
5. Update consumers (components/hooks) and tests. For store logic add unit test in `tests/database-ide.test.ts` as feasible; if testing localStorage, isolate state per test.
6. Run typecheck/lint/unit; manual reload verification if persistence behavior changed; report statuses honestly.

## Implementation Rules

- Preserve secret stripping: never persist password; keep `requiresPassword` behavior for previously live connections; no tokens/cookies/results/logs.
- Keep `activeTransactionId`, `isExecuting`, pending results runtime-only. Do not persist dialog open states.
- `resetAllPreferences` resets preferences only, not connections; `applySelectedDatabases` updates visibility locally, never drops.
- Keep `partialize` transformations pure and safe; `migrate` returns valid defaults on non-object/unknown persisted values.
- Avoid adding TanStack Query usage broadly; follow existing pattern (direct fetch in stores, `useQuery` only in two dialogs).

## Security Considerations

- Never add credentials or secret-bearing connection URLs to persisted fields; `connectionUrl` is already persisted as entered — treat as caveat, do not expand.
- Do not store raw driver errors containing credentials in state/logs that might be rendered or persisted.
- Ensure sensitive result payloads/EXPLAIN plans remain runtime-only.
- Do not add client-side bypasses of server session checks (e.g., trusting local state as auth).

## Testing Requirements

- Unit tests for store actions/persistence behavior (`tests/database-ide.test.ts`; existing preferences/visibility tests).
- Verify serialized localStorage omits passwords/results after changes (manual or unit).
- Typecheck/lint required; if UI reload behavior matters, E2E if built app/PG fixture available, else record `NOT RUN`/`BLOCKED`.

## Common Mistakes

- Forgetting to strip passwords in `partialize` or setting status connected in persisted state.
- Persisting `lastResult`/`explainPlan`/logs or dialog states.
- Bumping persisted shape without migration handling, breaking existing localStorage.
- Forgetting `finally` reset of loading/executing flags on error.
- Assuming TanStack Query caches all server data or duplicating state between store and query.
- Renaming localStorage key/version silently.

## Completion Checklist

- [ ] New state fields classified persisted vs runtime; sensitive data excluded.
- [ ] Actions safely update state/errors; loading flags reset.
- [ ] Persistence version/migrate handled if shape changed; keys preserved.
- [ ] Consumers/tests/docs updated; checks run with recorded statuses.

## Related Instructions

- [`../instructions/state-and-persistence.md`](../../instructions/state-and-persistence.md)
- [`../instructions/ui-components-and-themes.md`](../../instructions/ui-components-and-themes.md)
- [`../standards/state-persistence.md`](../../standards/state-persistence.md)
- [`../project/state-management.md`](../../project/state-management.md)
