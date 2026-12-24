---
name: manage-databases
description: Select visible server databases in Manage Databases and drop a database through the typed-name confirmation dialog and guarded objects API.
---

# Manage Databases

## Purpose

Explain how the IDE lists and filters server databases and how it safely drops a database, including the difference between hide/visibility and actual DROP, and the PostgreSQL maintenance-database guard.

## When to Use

- Applying database visibility selections, refreshing databases, or dropping a database.
- Modifying `manage-databases-dialog.tsx`, `drop-database-dialog.tsx`, `fetchAvailableDatabases`, `applySelectedDatabases`, `dropDatabase`, or the `drop` path in adapters.

## Required Context

- [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/known-gaps.md`](../../project/known-gaps.md), [`../project/ui-architecture.md`](../../project/ui-architecture.md).
- `components/database-explorer/dialogs/manage-databases-dialog.tsx`, `components/database-explorer/dialogs/drop-database-dialog.tsx`, `stores/connection-store.ts`, `app/api/db/objects/route.ts`, `lib/database/adapters/postgres-adapter.ts` (`dropObject`), `postgres-adapter`/`mysql-adapter` `discoverDatabases`.

## Project Architecture

`ManageDatabasesDialog` uses TanStack `useQuery` (`["manage-databases", connId, includeTemplates]`) to list databases from `POST /api/db/discover` `action: "databases"` (adapter `discoverDatabases(includeTemplates)`), shows checkboxes + Refresh + Apply. Apply calls `useConnectionStore.applySelectedDatabases(connectionId, names)` which updates `selectedDatabases`/visible `databases` in the tree only — no server DROP. `toggleIncludeTemplates` refetches with template flag (PostgreSQL-only effect). Dropping a database is a separate confirmed flow: `DropDatabaseDialog` requires typing the exact name and calls `dropDatabase`, which POSTs `/api/db/objects { operation: "drop", input: { kind: "database", name } }`; route validates and calls adapter `dropObject`. `PostgresAdapter.dropObject` throws if `input.name === config.database` (initial/maintenance DB) and otherwise runs quoted `DROP DATABASE`, closing pools for that DB. MySQL adapter drop path does not have the equivalent maintenance-DB guard.

## Step-by-Step Workflow

1. Click Manage Databases (toolbar/context menu; aria-label required) for a connection.
2. Toggle desired databases; Refresh reloads server list; Apply updates local visible databases. Note this never deletes server databases.
3. To actually drop a database: open context menu/action → `DropDatabaseDialog`; type exact database name; confirm. Verify maintenance-database error if attempting the connected initial DB (PostgreSQL).
4. After drop, refresh tree; ensure dropped DB disappears locally and is not selected elsewhere.
5. For implementation: keep TanStack Query key/includeTemplates handling, local-only Apply semantics, typed-name confirmation, maintenance-DB guard, pool cleanup, quoted DROP. Add engine-specific tests if affecting adapters.

## Implementation Rules

- Do not change Apply to call `DROP DATABASE`; visibility vs destruction must remain separate.
- Keep exact-name confirmation and destructive styling in DropDatabaseDialog; do not prefill the name or weaken validation.
- Keep PostgreSQL maintenance/initial database guard; if adding MySQL guard, implement in adapter and add integration tests (document parity in `known-gaps.md` if not done).
- Validate database name via Zod bounded schema; quote with engine helpers; only include `CASCADE` if explicitly requested/supported by UI (current drop request has no cascade from dialog unless added deliberately).
- Close pools for dropped database where implemented; avoid leaking connections.

## Security Considerations

- Dropping a database is destructive and irreversible; require typed confirmation and explicit action.
- Preserve session ownership (`getConnectionConfig(connectionId, sessionId)`), CSRF, Zod, and sanitized errors.
- Never expose credentials or allow dropping system/maintenance database silently; keep guard error clear.
- Do not allow SQL injection via database name; adapter quotes identifiers.

## Testing Requirements

- Integration: `"creates, renames, and drops a database safely"` in `tests/integration/db-integration.test.ts` (PG), Docker fixtures required; report `BLOCKED` if down.
- Unit: schema validation for database operations if changed.
- Typecheck/lint; manual/E2E if dialog labels change.

## Common Mistakes

- Treating Apply in Manage Databases as delete/drop.
- Dropping the connected initial database in PostgreSQL without guard error handling.
- Auto-filling the confirmed name or removing confirmation.
- Forgetting to close pools/remove local tree entry after drop.
- Assuming MySQL and PostgreSQL drop behavior/guards are identical.

## Completion Checklist

- [ ] Visibility Apply stays local-only; drop remains separate and confirmed.
- [ ] Exact-name + PostgreSQL maintenance guard preserved.
- [ ] Session/API validation and quoting intact; pools cleaned where applicable.
- [ ] Tests/checks run or blocked with honest statuses; docs updated.

## Related Instructions

- [`../instructions/database-explorer-and-dialogs.md`](../../instructions/database-explorer-and-dialogs.md)
- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../project/database-layer.md`](../../project/database-layer.md)
