# Adding or Extending a Database Adapter

Use when implementing a new engine or extending PostgreSQL/MySQL/MariaDB behavior. Skill: [`../skills/add-database-adapter/SKILL.md`](../skills/add-database-adapter/SKILL.md), workflow: [`../workflows/adapter-expansion.md`](../workflows/adapter-expansion.md), template: [`../templates/adapter-implementation-checklist.md`](../templates/adapter-implementation-checklist.md).

## Current Reality

- `DatabaseAdapter` interface and DTOs: `lib/database/adapters/database-adapter.ts`.
- Implemented: `PostgresAdapter` (`postgresql`) and `MysqlAdapter` (`mysql`, `mariadb`).
- `getAdapterForConfig` in `lib/database/connection-manager.ts` throws for `sqlite`, `mssql`, `mongodb`. The UI enum includes them; do not document them as live until an adapter exists end-to-end.
- Adapter pooling must go through `getPgPool`/`getMysqlPool`; do not create new pools in adapters or routes without adding manager support.

## Required Steps

1. **Read** [`../project/database-layer.md`](../project/database-layer.md), [`../project/data-model.md`](../project/data-model.md), [`../project/api-contracts.md`](../project/api-contracts.md), [`../project/database-safety.md`](../project/database-safety.md), and the existing adapters.
2. **Extend types if needed:** update `DatabaseEngine`/DTOs in `types/database.ts` and `database-adapter.ts` only if the new engine genuinely requires new shapes; keep existing engines compatible.
3. **Add adapter class** under `lib/database/adapters/` implementing every `DatabaseAdapter` method:
   - `testConnection` with version/latency.
   - Discovery: `discoverDatabases`, `getSchemas`, `getTables`, `getSchemaObjects`, `getColumns`, `getTableDetails`, `getObjectProperties`, `generateDDL`.
   - Mutations: `createObject`, `renameObject`, `dropObject`, `truncateTable`, `executeQuery`.
   - Quote identifiers using engine rules; parameterize values; never interpolate raw request strings.
   - Return `BackendQueryResult` with columns/rows mapped via the existing `toCellValue` pattern (Date → ISO, object → JSON string).
4. **Pooling:** add a pool factory in `connection-manager.ts` keyed per connection/database, with bounded pool size, timeouts, SSL mapping, and `closePoolsForDatabase`/`closePoolsForConnection` support. Do not bypass `globalThis` store.
5. **Selection:** register engine in `getAdapterForConfig`. Decide whether `sqlite`/`mssql`/`mongodb` can be supported by existing connection routes (host/port/auth model may need design); do not partially wire and claim support.
6. **Execution manager:** extend `executeManagedQuery`, `cancelActiveQuery`, `beginManagedTransaction`, `commitManagedTransaction`, `rollbackManagedTransaction`, `runOnPinnedTransaction`, and `ActiveQueryEntry`/`ManagedTransaction` engine unions if the engine supports live execution and transactions. Preserve session ownership, timeout, cancel mapping, and 10-minute auto-rollback semantics. If an engine cannot support a concept (e.g., `search_path`, transaction), branch explicitly and document.
7. **Explain:** update `editor-store` SQL explain wrapping and `lib/database/explain-parser.ts` plus `ExplainPlanView` if the engine's EXPLAIN JSON differs. Do not send PostgreSQL/MySQL syntax to another engine.
8. **Security/API validation:** update `connectionConfigSchema` in `lib/database/api-security.ts` only for engine-specific fields, keeping bounds; preserve `validateHostPolicy`, CSRF, session cookie flow.
9. **UI:** connection dialog engine choices, type lists in `table-designer-dialog.tsx`, icon mapping in `components/shared/db-icon.tsx`, and any engine-specific defaults. Do not add UI claims for unsupported operations; show clear errors or hide unavailable actions.
10. **Persistence:** avoid storing secrets; if live state changes, ensure `connection-store` partialize strips sensitive fields and marks disconnected on reload.
11. **Tests:** extend `tests/database-ide.test.ts` (quoting/parser/validation) and `tests/integration/db-integration.test.ts` with a real fixture service in `docker-compose.test.yml` (unique test DBs, cleanup). Update `project/known-gaps.md`, `project/database-layer.md`, and docs once verified.
12. **Verify:** typecheck, lint, unit, integration with fixture, manual checks. Report exact statuses.

## Adapter Quality Bar

- Every SQL string with dynamic identifiers quotes them; every data value uses placeholders.
- Queries against system catalogs must restrict to the intended database/schema and handle schema qualification correctly.
- Errors are descriptive but safe to pass through `sanitizeDbError`.
- Return shapes match `data-model.md` (`DatabaseInfo`, `SchemaInfo`, `SchemaObjectsInfo`, metadata interfaces) — no ad-hoc keys expected by a single caller.
- Do not silently return empty arrays for unsupported metadata unless the existing UI tolerates it; document partial coverage in `known-gaps.md`.

## Never

- Add an adapter that advertises features it does not implement.
- Create unmanaged connections or keep them outside `globalThis` maps.
- Interpolate user identifiers without quoting or values without parameters.
- Add a dependency/engine driver without explicit task approval and lockfile update.

## Related

- [`metadata-and-ddl.md`](./metadata-and-ddl.md)
- [`transactions-and-cancellation.md`](./transactions-and-cancellation.md)
- [`../project/database-safety.md`](../project/database-safety.md)
