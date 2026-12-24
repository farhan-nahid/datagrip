# Adapter Implementation Checklist

Use with [`../instructions/new-database-adapter.md`](../instructions/new-database-adapter.md), [`../workflows/adapter-expansion.md`](../workflows/adapter-expansion.md), and [`../skills/add-database-adapter/SKILL.md`](../skills/add-database-adapter/SKILL.md).

## Scope

- Engine(s):
- Connection model (host/port/user/password/URL/SSL):
- Required capabilities: [ ] test [ ] discovery [ ] query [ ] EXPLAIN [ ] DDL/objects [ ] grid edit [ ] transactions [ ] cancel
- Driver required? Existing in `package.json`? Approval for new dependency?

## Interface (`lib/database/adapters/database-adapter.ts`)

- [ ] `testConnection` returns `{ ok, version, latencyMs }`
- [ ] `discoverDatabases(includeTemplates?)` → `DatabaseInfo[]`
- [ ] `getSchemas(database)` → `SchemaInfo[]`
- [ ] `getTables` / `getSchemaObjects` → `SchemaObjectsInfo` (explicit empty arrays + docs for unsupported)
- [ ] `getColumns` / `getTableDetails` → metadata DTO shapes
- [ ] `createObject` / `renameObject` / `dropObject` / `truncateTable`
- [ ] `executeQuery` → `BackendQueryResult` (row/cell mapping consistent with `toCellValue`)
- [ ] `getObjectProperties` / `generateDDL`
- [ ] Identifier quoting helper and parameter placeholder rules implemented/tested
- [ ] `getAdapterForConfig` updated; unsupported engines still throw clearly

## Pools and Managers (`connection-manager.ts`, `execution-manager.ts`)

- [ ] Pool factory bounded (max connections, connect timeout, idle/statement timeout), SSL mapping, keyed per connection/database in `globalThis`
- [ ] `closePoolsForDatabase`/`closePoolsForConnection` handle new pools
- [ ] Active query tracking with session ownership, backend ID capture, timeout handling, cancellation (parameterized)
- [ ] Transaction pinning, begin/commit/rollback, session checks, 10-minute auto-rollback cleanup
- [ ] Engine differences explicit (don't assume MariaDB == MySQL; search_path, timeout, EXPLAIN, multi-statements)
- [ ] `runtime` stays Node; no direct route driver use

## API / Security (`api-security.ts`, routes)

- [ ] Engine enum/config validation updated with bounds; host policy applied
- [ ] CSRF/session/body-limit/sanitize unchanged
- [ ] Explain wrapping/parser (`explain-parser.ts`) updated if needed
- [ ] Grid-edit engine branch uses quoted identifiers/placeholders/transaction + PK checks
- [ ] Maintenance/initial DB drop guard where applicable

## UI / State

- [ ] Connection dialog engine options & defaults accurate; no fake live support
- [ ] Table designer types; `db-icon`; explorer/context-menu engine branching
- [ ] Connection persistence still strips secrets; no unsupported claims in docs/UI

## Tests / Docs / Evidence

- [ ] Unit tests added for quoting/schema/parser (`tests/database-ide.test.ts`)
- [ ] Fixture service added to `docker-compose.test.yml` if needed (isolated ports/credentials)
- [ ] Integration tests added in `tests/integration/db-integration.test.ts` with cleanup/unique names
- [ ] Docs updated: `project/database-layer.md`, `project/known-gaps.md`, `project/testing-strategy.md`, relevant instructions/skills
- [ ] Commands run: typecheck, lint, unit, integration with fixtures, build/E2E if UI — statuses recorded `PASS|FAIL|NOT RUN|BLOCKED` with evidence
