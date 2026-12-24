# Workflow: Database Feature Delivery

Focused playbook for features that change SQL execution, metadata, objects, grid/imports, transactions, or cancellation. Pair with [`database-safety.md`](../instructions/database-safety.md) and [`verify-database-safety`](../skills/verify-database-safety/SKILL.md).

## 1. Establish Current Behavior

- Read [`../project/database-layer.md`](../project/database-layer.md), [`../project/api-contracts.md`](../project/api-contracts.md), [`../project/database-safety.md`](../project/database-safety.md).
- Inspect relevant route handler, `connection-manager.ts`, `execution-manager.ts`, adapters, and client caller/store action.
- Confirm engine support: PostgreSQL and MySQL/MariaDB are implemented; SQLite/MSSQL/MongoDB throw in `getAdapterForConfig`. Identify PG/MariaDB differences (search_path, timeout, EXPLAIN, metadata depth).

## 2. Design the Contract and SQL Path

- Define request/response shape and Zod schema bounds (IDs ≤128, SQL ≤500k, timeout 500–300000, grid ops ≤500, body ≤2 MB).
- Decide SQL construction: parameterize values (`$n`/`?`), quote identifiers with `quotePgIdent`/`quoteMysqlIdent`, use transactions for multi-step writes, keep PK validation for update/delete.
- Confirm confirmations/warnings for destructive actions and `EXPLAIN ANALYZE`; preserve maintenance-DB drop guard.
- Verify session/ownership checks use `getConnectionConfig(connectionId, sessionId)` / `tx.sessionId` etc.

## 3. Implement Across Layers

- Server: route pipeline (`verifyCsrfOrigin`, `getOrCreateSessionId`, `parseJsonWithLimit`, schema parse, session lookup, `sanitizeDbError`), manager/adapters, pool lifecycle.
- Types: update `types/database.ts`/DTOs if needed.
- Client: `connection-store`/`editor-store` actions, component/dialog/toolbar wiring, loading/error reset in `finally`, selection/grid state, no persistence of sensitive/result data.
- Docs: `project/api-contracts.md`, `project/database-layer.md`, `project/known-gaps.md`, instructions/skills.

## 4. Test and Verify Against Real Databases

- Unit: schema/validation/sanitization/quoting/parser tests (`tests/database-ide.test.ts`).
- Integration: start Docker fixtures (`docker-compose.test.yml`: PG 18 54329, MySQL 8.4 33069, MariaDB 11 33079), run `npx vitest run tests/integration/db-integration.test.ts`; extend tests for new behavior (unique temp DBs/tables, cleanup).
- Typecheck/lint required. Build/E2E if UI flow changes and prerequisites exist.
- Record exact statuses/output; if Docker is unavailable, report integration `BLOCKED` (e.g., ECONNREFUSED), not pass.

## 5. Report

Report changed files, safety impact (parameterization, quoting, transactions, sessions, credentials, confirmations), engine differences, tests run with statuses and evidence, remaining gaps. Use [`../templates/test-report.md`](../templates/test-report.md).

## Related

- [`feature-development.md`](./feature-development.md)
- [`database-integration-verification.md`](./database-integration-verification.md)
- [`security-review.md`](./security-review.md)
- [`../agents/backend-api-engineer.md`](../agents/backend-api-engineer.md)
