---
name: discover-databases-and-schemas
description: Discover server databases, schemas, objects, columns, properties, and DDL through /api/db/discover and the explorer's lazy-loading store actions.
---

# Discover Databases and Schemas

## Purpose

Explain how the IDE fetches and caches database metadata on demand, how the explorer/Manage Databases dialog use discovery endpoints, and how to extend discovery safely for PostgreSQL and MySQL/MariaDB.

## When to Use

- Inspecting server databases/schemas/objects or debugging why tree nodes are empty/loading.
- Modifying `/api/db/discover`, adapter metadata queries, `connection-store` load actions, or `manage-databases-dialog.tsx`/`explorer-dialogs.tsx`.

## Required Context

- [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-layer.md`](../../project/database-layer.md), [`../project/data-model.md`](../../project/data-model.md), [`../project/state-management.md`](../../project/state-management.md).
- `app/api/db/discover/route.ts`, `stores/connection-store.ts`, `components/database-explorer/explorer.tsx`, `components/database-explorer/dialogs/manage-databases-dialog.tsx`, `components/database-explorer/dialogs/explorer-dialogs.tsx`, adapters.

## Project Architecture

`POST /api/db/discover` validates `{ connectionId, action, database?, schema?, table?, includeTemplates?, object? }`, checks session-owned config (404 if inactive), resolves adapter (`getAdapterForConfig`), and dispatches:
- `databases` → `adapter.discoverDatabases(includeTemplates)` (returned in Manage Databases dialog with `includeTemplates`).
- `schemas` → `adapter.getSchemas(database)`.
- `schemaObjects` → `adapter.getSchemaObjects(database, schema)` (tables/views/functions/procedures/sequences/types).
- `columns` → `adapter.getTableDetails(database, schema, table)` (used by `loadTableColumns`; returns `details`).
- `properties` → `adapter.getObjectProperties(object)` (ExplorerDialogs `useQuery` key `["object-properties", connectionId, object]`).
- `ddl` → `adapter.generateDDL(object)`.
Explorer loading is lazy: `loadSchemas` on database expand, `loadSchemaObjects` on schema expand, `loadTableColumns` on table expand, setting loading flags and mapping DTOs into `DatabaseMetadata`/`SchemaMetadata`/`TableMetadata`. Persisted connections only store database shells without schemas; after reconnect they are fetched again. `ManageDatabasesDialog` uses TanStack `useQuery` key `["manage-databases", connId, includeTemplates]`; Apply calls `applySelectedDatabases` to update visibility locally without dropping.

## Step-by-Step Workflow

1. Ensure live connection and session (reconnect if needed).
2. Expand connection/database/schema/table in explorer, or open Manage Databases to list server databases and choose visible ones.
3. Inspect results from API: verify session config, action-specific required fields, and adapter capability for engine.
4. For bugs: check loading flags (`schemasLoaded`, `objectsLoaded`, `columnsLoaded`, `isLoading`) and error handling in store actions; ensure failures don't leave nodes stuck loading.
5. For changes: update Zod schema/route if new action/fields, adapter methods/DTOs, store mapping, and UI (explorer/dialog). Keep TanStack Query only where already used (Manage Databases, Properties) unless task requires broader change.
6. Update docs/tests; run typecheck/lint/unit; integration with Docker fixtures for adapter changes.

## Implementation Rules

- Do not eager-load schemas for hidden databases or persist loaded metadata in localStorage.
- Keep case/identifier handling correct per engine; quote catalog query identifiers where needed.
- Filter system schemas appropriately; preserve optional template inclusion for PG (`discoverDatabases(includeTemplates)`; MySQL ignores).
- Missing required fields throw clear errors caught to `{ ok: false, error }` HTTP 400; inactive connection 404.
- Properties/DDL requests use `object` with allowed `type` enum and bounded names.

## Security Considerations

- Keep session ownership check via `getConnectionConfig(connectionId, sessionId)`; never accept config inline.
- CSRF, body limit, Zod bounds, sanitized errors remain in place.
- Do not expose connection passwords/configs in properties/DDL responses; sanitize errors.
- Do not add discovery actions that execute arbitrary SQL from request bodies (except existing query route).

## Testing Requirements

- Unit: `queryRequestSchema`-style schema tests for discovery if changed (add in `tests/database-ide.test.ts`).
- Integration: discovery tests for PG/MySQL/MariaDB in `tests/integration/db-integration.test.ts` (connect/discover schemas/tables/columns). Docker fixtures required; mark `BLOCKED` if not running.
- Typecheck + lint.

## Common Mistakes

- Forgetting `columns` action uses `getTableDetails` and returns `details`, not columns array.
- Persisting loaded schemas/columns into localStorage or assuming they exist after reload.
- Assuming MySQL has functions/procedures/sequences/types parity with PostgreSQL.
- Calling `discoverDatabases` without `includeTemplates` or ignoring session config lookup.
- Mixing TanStack Query pattern into explorer when store already handles loading; double-fetching.

## Completion Checklist

- [ ] Session-owned connection and action-specific validation checked.
- [ ] Lazy loading/flags resolved on success and error.
- [ ] Adapter capability/gaps accurately accounted for engine.
- [ ] Docs/tests updated; checks run with honest statuses.

## Related Instructions

- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/api-route-changes.md`](../../instructions/api-route-changes.md)
- [`../instructions/state-and-persistence.md`](../../instructions/state-and-persistence.md)
- [`../project/api-contracts.md`](../../project/api-contracts.md)
