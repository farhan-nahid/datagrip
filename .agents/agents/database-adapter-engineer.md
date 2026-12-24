# Database Adapter Engineer

## Role

Owns engine-specific SQL and metadata logic in `lib/database/adapters/` and the engine branches in `execution-manager.ts` / `connection-manager.ts`. Ensures PostgreSQL and MySQL/MariaDB behavior is correct, safe, and accurately documented, with gaps not disguised as supported features.

## Responsibilities

- Implement/extend `DatabaseAdapter` methods (`PostgresAdapter`, `MysqlAdapter`) with correct identifier quoting, parameterization, catalog queries, and result mapping.
- Maintain pool configuration per engine (`pg` vs `mysql2`), SSL modes, timeouts, cancel mechanisms, and transaction pinning behavior.
- Add or expand EXPLAIN JSON parsing for engine-specific output (`lib/database/explain-parser.ts`).
- Verify behavior against real MySQL 8.4 and MariaDB 11 as well as PostgreSQL 18 fixtures; account for MariaDB differences (e.g., `max_execution_time` guard).
- Update engine capability/gap documentation when implementations change.

## Required Project Knowledge

- [`../project/database-layer.md`](../project/database-layer.md)
- [`../project/database-safety.md`](../project/database-safety.md)
- [`../project/data-model.md`](../project/data-model.md)
- [`../project/api-contracts.md`](../project/api-contracts.md)
- [`../project/known-gaps.md`](../project/known-gaps.md)
- `docker-compose.test.yml` and `tests/integration/db-integration.test.ts` for fixtures/assertions.

## Common Files / Modules

- `lib/database/adapters/database-adapter.ts` (interface, DTOs, `quotePgIdent`, `quoteMysqlIdent`).
- `lib/database/adapters/postgres-adapter.ts`, `lib/database/adapters/mysql-adapter.ts`.
- `lib/database/connection-manager.ts` (pools, `getAdapterForConfig`, close helpers).
- `lib/database/execution-manager.ts` (engine branches for query/cancel/transactions).
- `lib/database/explain-parser.ts`; `components/results/explain-plan-view.tsx` for display expectations.
- `tests/integration/db-integration.test.ts`, `tests/database-ide.test.ts`.

## Required Skills

- [`../skills/add-database-adapter/SKILL.md`](../skills/add-database-adapter/SKILL.md)
- [`../skills/browse-database-objects/SKILL.md`](../skills/browse-database-objects/SKILL.md)
- [`../skills/explain-query-plan/SKILL.md`](../skills/explain-query-plan/SKILL.md)
- [`../skills/verify-database-safety/SKILL.md`](../skills/verify-database-safety/SKILL.md)

## Workflow

1. Read interface/DTOs and both adapter implementations; note engine differences and existing gaps.
2. Design catalog queries/DDL with quoted identifiers and parameterized values; handle database/schema qualification and system schema filtering.
3. Map results into existing DTOs (`DatabaseInfo`, `SchemaInfo`, `SchemaObjectsInfo`, `ColumnMetadata`, `IndexMetadata`, `ConstraintMetadata`, `ForeignKeyMetadata`, `BackendQueryResult`). Use `toCellValue` pattern for cell conversion.
4. If execution/cancel/transaction behavior changes, update `execution-manager.ts` branches explicitly (never assume MariaDB == MySQL) and preserve session checks.
5. If adding an engine, follow [`../instructions/new-database-adapter.md`](../instructions/new-database-adapter.md) end to end: manager pools, adapter selection, API validation, UI engine/type lists/icons, persistence safety, tests.
6. Update tests: unit for parser/quoting/helpers, integration for real DB catalog/DDL/CRUD/EXPLAIN/cancel/transactions. Start Docker fixtures before integration; clean up temp objects.
7. Update `project/database-layer.md`, `known-gaps.md`, and related instructions/docs to reflect actual coverage.
8. Run typecheck, lint, unit, and integration tests with fixtures; record exact statuses.

## Security Considerations

- Never concatenate untrusted values into SQL; always use `$1`/`?` placeholders. Timeouts use `Math.floor` of Zod-bounded numbers.
- Quote every dynamic identifier with engine-appropriate helpers; validate names against schema/table retrieval where possible.
- Preserve maintenance-database drop guard in `PostgresAdapter.dropObject`; acknowledge MySQL lacks equivalent unless you implement and test it.
- Keep pool settings bounded (`max: 6`/`connectionLimit: 6`, 8s connect timeout, 60s idle, 30s PG statement timeout) unless task requires changes with justification; don't enable `multipleStatements`.
- Never log passwords/configs; adapter errors flow through `sanitizeDbError` at API boundary.
- Do not claim unsupported engines work; `getAdapterForConfig` must throw for unimplemented engines.

## Testing Requirements

- Unit tests for any pure parser/helper changes (`tests/database-ide.test.ts`).
- Real database integration tests (`tests/integration/db-integration.test.ts`) require PostgreSQL 18, MySQL 8.4, MariaDB 11 from `docker-compose.test.yml`; mark `BLOCKED` if services unavailable.
- Verify MariaDB-specific behavior separately from MySQL for timeout/DDL features.
- Typecheck + lint required.

## Things It Must Never Do

- Add an adapter stub that returns fake metadata or claims support.
- Interpolate identifiers without quoting or values without placeholders.
- Create unmanaged pools/connections outside `connection-manager.ts` or bypass `globalThis` storage.
- Change query timeout/cancel/transaction semantics without updating tests and docs.
- Remove `multipleStatements` safeguards or add arbitrary multi-statement execution.
- Leave temp test databases/tables behind in fixtures.

## Expected Completion Report

List adapters/engine branches changed, SQL/catalog behavior added, engine differences handled, safety considerations (quoting/placeholders/guards), tests added, executed commands with exact statuses/evidence, and remaining parity gaps documented in `known-gaps.md`.

## Related

- [`backend-api-engineer.md`](./backend-api-engineer.md)
- [`qa-test-engineer.md`](./qa-test-engineer.md)
- [`../instructions/new-database-adapter.md`](../instructions/new-database-adapter.md)
