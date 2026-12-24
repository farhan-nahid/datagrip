# Metadata, DDL, and Object Operations

Reference: [`../project/database-layer.md`](../project/database-layer.md), [`../project/api-contracts.md`](../project/api-contracts.md), [`../project/data-model.md`](../project/data-model.md).

## Where Things Live

- Interface/DTOs and quoting: `lib/database/adapters/database-adapter.ts`.
- Implementations: `lib/database/adapters/postgres-adapter.ts`, `lib/database/adapters/mysql-adapter.ts`.
- Discovery API: `POST /api/db/discover` (`databases | schemas | schemaObjects | columns | properties | ddl`).
- Mutation API: `POST /api/db/objects` (`create | rename | drop | truncate`).
- Client actions: `stores/connection-store.ts` (`fetchAvailableDatabases`, `applySelectedDatabases`, `refreshDatabases`, `loadSchemas`, `loadSchemaObjects`, `loadTableColumns`, `createDatabase`, `renameDatabase`, `dropDatabase`, `createSchema`, `renameSchema`, `dropSchema`, `createTable`, `renameTable`, `truncateTable`, `dropTable`, `renameColumn`, `dropColumn`).
- UI: explorer tree, `DatabaseContextMenu`, `ExplorerDialogs`, `ManageDatabasesDialog` (TanStack `useQuery`), `DropDatabaseDialog`, `TableDesignerDialog`, `SchemaToolsDialog`, `DdlDialog`.

## Data Flow Rules

- Discovery requests include `connectionId` and `action` (and required database/schema/table/object). Server looks up config for the session, selects adapter, returns DTOs matching `types/database.ts` (`DatabaseMetadata`, `SchemaMetadata`, `TableMetadata`, etc.). Keep server DTOs (`DatabaseInfo`, `SchemaInfo`, `TableInfo`, `SchemaObjectsInfo`) aligned with client mapping.
- Explorer loads lazily: `loadSchemas` on database expand, `loadSchemaObjects` on schema expand, `loadTableColumns` on table expand. Do not eager-load everything; avoid loading schemas for hidden databases.
- `ManageDatabasesDialog` Apply calls `applySelectedDatabases` to update local visibility (`selectedDatabases`/databases) only; it does not drop databases. `DropDatabaseDialog` is the only drop path and requires typing the name.
- Object mutations must update local metadata only after API success and show errors otherwise. Refresh after create/rename/drop as existing actions do.
- PostgreSQL `dropObject` blocks dropping `config.database` (initial/maintenance). Preserve this and the typed-name dialog. MySQL currently lacks the equivalent guard — do not claim it exists; adding one requires implementation + tests.
- DDL generation: `generateDDL(object)` returns SQL text shown in `DdlDialog`; context menu may open generated SQL templates in a console. Generation is read-only; execution only happens when user explicitly runs it in the editor/table designer.
- Table designer builds a quoted `CREATE TABLE` statement and executes via `/api/db/query`; keep quoting, type lists per engine, PK/null/unique/auto-increment/default semantics correct for both PostgreSQL and MySQL. Do not send PostgreSQL-only syntax to MySQL.

## Metadata Gaps to Respect

- PostgreSQL `getTableDetails` currently returns `foreignKeys: []`; MySQL `getTableDetails` returns only columns. Structure panel and columns loading depend on this. Do not display fake FKs; if asked to fix, implement catalog queries + integration tests and update `known-gaps.md`.
- MySQL `getSchemaObjects` returns tables/views with empty arrays for functions/procedures/sequences/types; do not assume parity with PG.
- `IntrospectionLevel` values (`1|2|3|4|custom`) are stored/displayed but no runtime branching found; do not claim they control discovery depth.

## Safety

- Quote all identifiers with `quotePgIdent`/`quoteMysqlIdent`; validate object names via Zod (max 128 chars) and ensure they are identifiers, not SQL fragments. `DROP ... CASCADE` only when user opted in and UI confirmed.
- Truncate and drop are destructive: confirmation required, no silent execution.
- Close pools when dropping a database where implemented (`closePoolsForDatabase`); keep this for server resource hygiene.

## Related

- [`database-safety.md`](./database-safety.md)
- [`new-database-adapter.md`](./new-database-adapter.md)
- [`../skills/browse-database-objects/SKILL.md`](../skills/browse-database-objects/SKILL.md)
- [`../skills/design-table/SKILL.md`](../skills/design-table/SKILL.md)
