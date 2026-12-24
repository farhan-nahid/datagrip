# Workflow: Adapter Expansion

Playbook for adding a new database engine or meaningfully extending PostgreSQL/MySQL/MariaDB adapter coverage. Use with [`adapter-implementation-checklist.md`](../templates/adapter-implementation-checklist.md) and [`../instructions/new-database-adapter.md`](../instructions/new-database-adapter.md).

## 1. Feasibility and Scope

- Confirm explicitly what "support engine X" means in the task: connection/test only, discovery, query execution, DDL/mutations, transactions, cancel, EXPLAIN, grid edits.
- Check `package.json` for an existing driver; adding a new driver dependency requires approval and lockfile update. Current live support: `postgresql` via `pg`, `mysql`/`mariadb` via `mysql2`; `getAdapterForConfig` throws for `sqlite`, `mssql`, `mongodb`.
- Review [`../project/data-model.md`](../project/data-model.md), [`../project/database-layer.md`](../project/database-layer.md), [`../project/known-gaps.md`](../project/known-gaps.md).
- Decide connection fields/URL handling (`ServerConnectionConfig`, `resolveConfigWithUrl`) and whether host policy/credentials model applies; document any limitations.

## 2. Interface and Types

- Read `lib/database/adapters/database-adapter.ts`; implement all `DatabaseAdapter` methods and DTO shapes. Avoid partial implementations that silently return fake empty data for required capabilities; branch/document unsupported metadata clearly.
- Add engine identifier quoting helper/value placeholders, result row mapping (`toCellValue`: Date→ISO, object→JSON string), and engine-specific `DatabaseEngine`/validation handling.

## 3. Server Integration

- `connection-manager.ts`: add pool factory/config (bounded pool, timeouts, SSL behavior), close helpers (`closePoolsForDatabase`/`closePoolsForConnection`), register engine in `getAdapterForConfig`.
- `execution-manager.ts`: extend engine unions/branches for query execution, session ownership, timeouts, cancellation, pinned transactions, 10-minute auto-rollback; unsupported features throw clear errors. Keep parameterized cancel queries; explicit differences (e.g., MariaDB vs MySQL).
- `api-security.ts`: engine enum/config validation bounds; preserve CSRF/cookie/body-limit/host-policy/sanitize.
- Explain support: `lib/database/explain-parser.ts` plus `editor-store` wrapper syntax and `ExplainPlanView` compatibility.

## 4. Client and UI Wiring

- Connection dialog engine/type options and test/connect behavior; do not show live capability before backend is implemented.
- Table designer type lists, `components/shared/db-icon.tsx` icons, explorer/context-menu engine branching (`isPg` etc.), DDL/object actions supported.
- Grid-edit route branches if needed (identifier quoting/placeholders/transaction APIs) preserving PK/column validation/limit.
- Persistence stripping remains safe (no new secret fields in localStorage).

## 5. Fixtures and Tests

- Add fixture service to `docker-compose.test.yml` if needed (local ports/credentials, isolated test DBs), and integration config/tests in `tests/integration/db-integration.test.ts` (connection, discovery, CRUD/DDL, timeout, cancel, transactions, session isolation).
- Unit tests for quoting/schema/parser (`tests/database-ide.test.ts`).
- Update `project/testing-strategy.md`, `project/database-layer.md`, `project/known-gaps.md`, instructions/skills.

## 6. Verification and Report

- Run typecheck, lint, unit; integration with real fixtures; build/E2E if UI changed. Report statuses `PASS`/`FAIL`/`NOT RUN`/`BLOCKED` with evidence; list feature coverage vs limitations honestly.

## Related

- [`../skills/add-database-adapter/SKILL.md`](../skills/add-database-adapter/SKILL.md)
- [`../agents/database-adapter-engineer.md`](../agents/database-adapter-engineer.md)
- [`../workflows/database-integration-verification.md`](./database-integration-verification.md)
