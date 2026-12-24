# Standard: Database SQL Safety

Mandatory rules for all SQL construction and execution in this repository. Reference: [`../project/database-safety.md`](../project/database-safety.md).

## SQL Construction

1. **Values always parameterized.** PostgreSQL uses `$1, $2, ...` (`pg`), MySQL/MariaDB uses `?` (`mysql2`). Never concatenate/template user-supplied values, even strings that look numeric. Timeout values are the only numeric interpolation and only after `Math.floor` of Zod-validated ms (500–300000).
2. **Identifiers validated and quoted.** Use `quotePgIdent` (doubles `"`) for PostgreSQL and `quoteMysqlIdent` (doubles backticks) for MySQL/MariaDB for every dynamic table/schema/column/database name. Never interpolate raw identifier strings or accept qualified SQL fragments as names.
3. **Validate against live metadata where possible.** Grid-edit checks operations against `adapter.getColumns`; object operations validate Zod-bounded names.
4. **No multi-statement changes for MySQL.** `multipleStatements` stays disabled; don't enable it to run scripts. Engine-specific syntax differences (EXPLAIN, search_path, DDL) stay branched.
5. **No destructive SQL without explicit user action.** `DROP`, `TRUNCATE`, `DELETE` without `WHERE`, `ALTER ... DROP` require confirmation UI (`ConfirmDialog`, typed-name `DropDatabaseDialog`, PG maintenance-DB guard) and never run automatically/silently. Don't wire `confirmBeforeDrop` to skip confirmations.
6. **`EXPLAIN ANALYZE` warning.** It executes the statement; keep the confirmation dialog before `runQuery(undefined, "explain_analyze")` and any new analyze entry point.
7. **Transaction boundaries.** Multi-step writes (grid-edit/import, managed transactions) must keep atomic rollback on error and never release pinned transaction connections early. Preserve the 10-minute auto-rollback timer and its cleanup.
8. **Session/ownership checks.** Every API operation uses `getConnectionConfig(connectionId, sessionId)`, transaction checks require matching `sessionId` and `connectionId`, cancel requires matching session. Don't bypass.
9. **Engine-specific guards.** Preserve PG maintenance database drop guard and pool close behavior; remember MariaDB vs MySQL `max_execution_time` difference; don't claim timeout parity across engines without implementation/tests.
10. **Secrets.** Never log/return credentials or persist passwords/results client-side; use `sanitizeDbError`. Don't add SQLite/MSSQL/MongoDB support claims; `getAdapterForConfig` throws.

## Prohibited Patterns

```ts
// BAD: interpolated value or identifier
await pool.query(`DELETE FROM ${schema}.${table} WHERE id = '${id}'`)
await client.query(`SET search_path TO ${schema}`) // unquoted

// GOOD: quoted identifier + parameterized value
await pool.query(`DELETE FROM ${quotePgIdent(schema)}.${quotePgIdent(table)} WHERE "id" = $1`, [id])
await client.query(`SET search_path TO ${quotePgIdent(schema)}, public;`)
```

- No raw `error.message` returned to clients; wrap with `sanitizeDbError` in route catch.
- No ad-hoc pools/clients outside `connection-manager.ts`/`execution-manager.ts`.
- No destructive test operations outside Docker fixture databases/temp unique names.

## Required Evidence

When changing SQL/safety behavior, add or update tests: quoting/validation/sanitization unit tests in `tests/database-ide.test.ts`; integration tests for timeout/cancel/transactions/grid/CRUD against Docker fixtures (`tests/integration/db-integration.test.ts`). Report statuses `PASS`/`FAIL`/`NOT RUN`/`BLOCKED` with output. Include a safety-impact summary in the final report.
