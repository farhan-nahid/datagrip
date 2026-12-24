---
name: add-database-adapter
description: Add or extend a database engine adapter end-to-end in this DataGrip IDE, covering adapter interface, pools, manager selection, execution, API validation, UI, and tests.
---

# Add Database Adapter

## Purpose

Provide a repeatable procedure for implementing a new engine adapter (or extending existing PostgreSQL/MySQL/MariaDB coverage) without breaking session, security, or execution invariants.

## When to Use

- Task explicitly asks to support another engine (e.g., SQLite, SQL Server, MongoDB) or add missing adapter capabilities.
- Extending `lib/database/adapters/`, `connection-manager.ts`, `execution-manager.ts`, or adapter-related metadata.

## Required Context

- [`../project/database-layer.md`](../../project/database-layer.md), [`../project/data-model.md`](../../project/data-model.md), [`../project/api-contracts.md`](../../project/api-contracts.md), [`../project/database-safety.md`](../../project/database-safety.md), [`../project/known-gaps.md`](../../project/known-gaps.md).
- [`../instructions/new-database-adapter.md`](../../instructions/new-database-adapter.md), [`../templates/adapter-implementation-checklist.md`](../../templates/adapter-implementation-checklist.md), [`../workflows/adapter-expansion.md`](../../workflows/adapter-expansion.md).
- `lib/database/adapters/database-adapter.ts`, `postgres-adapter.ts`, `mysql-adapter.ts`, `connection-manager.ts`, `execution-manager.ts`, `explain-parser.ts`.

## Project Architecture

`DatabaseAdapter` defines test/discovery/DDL/query methods with DTOs in `database-adapter.ts` plus `quotePgIdent`/`quoteMysqlIdent`. `connection-manager.ts` holds session configs and pools in `globalThis.__datagripDbStore` and maps engines in `getAdapterForConfig` (currently throws for sqlite/mssql/mongodb). `execution-manager.ts` holds `activeQueries`/`transactions` in `globalThis.__datagripExecStore`, branches explicitly by engine for timeouts, schema selection, cancel, and transactions. `api-security.ts` validates connection config engine enum. UI (connection dialog, table designer types, icons, explorer) assumes engine options; adding live support requires wiring UI behaviors honestly. Tests use `tests/database-ide.test.ts` (unit) and `tests/integration/db-integration.test.ts` with `docker-compose.test.yml` fixtures.

## Step-by-Step Workflow

1. Confirm task scope and architecture design: connection model (host/port/user/pass/URL), pooling driver, transaction/cancel/EXPLAIN support, metadata coverage. If adding an unsupported engine, note if driver dependency is required (do not add dependencies without explicit approval/lockfile update).
2. Implement adapter class under `lib/database/adapters/` with every `DatabaseAdapter` method; map rows/cells consistently; use engine identifier quoting and parameter placeholders.
3. Add pool management in `connection-manager.ts` (bounded pools, timeouts, SSL, close helpers) and register engine in `getAdapterForConfig`.
4. Extend `execution-manager.ts` engine types/branches for query execution, session ownership, timeout, cancel, transactions/pinned connections, and 10-minute cleanup; explicit unsupported branches must throw clear errors.
5. Update `api-security.ts` validation only as needed; preserve bounds/CSRF/session/sanitization. Update `explain-parser.ts` and editor explain wrappers if engine needs different syntax.
6. Wire UI honestly: connection dialog engine enum/options, table designer types, `db-icon`, context menu engine branching, docs. Do not expose live actions that fail due to unimplemented adapter methods.
7. Add tests: unit for quoting/schema/parser; integration tests with fixture service in `docker-compose.test.yml` (ports/credentials, unique temp DBs, cleanup); update `testing-strategy.md` and `known-gaps.md`.
8. Update `.agents/project/*` and instructions/skills to reflect capabilities and gaps.
9. Run typecheck, lint, unit, integration with Docker, build/E2E if UI changed; report exact statuses.

## Implementation Rules

- Use manager pools/session maps; no module-level ad hoc pools/clients or process state outside `globalThis` stores.
- Quote identifiers with engine-correct helper; parameterize all values; never interpolate untrusted input.
- Keep existing PostgreSQL/MySQL/MariaDB behavior unchanged unless part of task; add engine branches explicitly (MariaDB vs MySQL differences precedent).
- Preserve DTO shapes expected by client mapping (`SchemaObjectsInfo`, metadata interfaces, etc.).
- If an engine lacks transactions/search_path, branch explicitly and document limitation rather than faking success.

## Security Considerations

- Preserve CSRF, session cookie/session ownership, body limit, Zod validation, host policy, and `sanitizeDbError` for routes touching new engine.
- Don't weaken `validateHostPolicy` for new engines; document SSRF string-only limitation in updated docs.
- Never log or persist credentials; update connection-store partialize if new secret fields appear (strip them).
- Destructive DDL from new adapter must respect maintenance/initial DB guards where applicable and UI confirmations.

## Testing Requirements

- Unit tests (`tests/database-ide.test.ts`) for quoting, schema/parser/validation helpers.
- Integration tests (`tests/integration/db-integration.test.ts`) against real engine fixture from `docker-compose.test.yml`, including connection, discovery, CRUD/DDL, timeout, cancel, transaction rollback/commit, session isolation.
- If Docker/service unavailable, mark `BLOCKED`; do not claim adapter verified.
- Typecheck/lint required; build/E2E if UI changes.

## Common Mistakes

- Implementing only `getSchemas`/`getTables` and leaving other interface methods missing/incorrect.
- Forgetting pool cleanup on disconnect/delete or database drop.
- Treating MySQL and MariaDB identically for timeouts/DDL without checking behavior.
- Updating UI to show engine support before adapter/execution/security are wired and tested.
- Adding driver dependency without confirmation/lockfile updates.
- Reporting integration tests passed without fixtures running.

## Completion Checklist

- [ ] Adapter implements full interface with correct quoting/parameterization/DTO mapping.
- [ ] Pools/session store/manager selection/execution branches updated.
- [ ] UI, schemas, docs accurately reflect supported vs unsupported behavior.
- [ ] Tests added and executed with fixtures (or `BLOCKED` recorded).
- [ ] Typecheck/lint statuses recorded; known gaps documented.

## Related Instructions

- [`../instructions/new-database-adapter.md`](../../instructions/new-database-adapter.md)
- [`../instructions/database-safety.md`](../../instructions/database-safety.md)
- [`../instructions/metadata-and-ddl.md`](../../instructions/metadata-and-ddl.md)
- [`../instructions/testing.md`](../../instructions/testing.md)
