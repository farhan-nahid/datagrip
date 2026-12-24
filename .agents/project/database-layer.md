# Database Layer

Server-side database code lives in `lib/database/`. Client code never imports drivers directly; all SQL execution crosses the `/api/db/*` routes.

## Adapter Interface — `lib/database/adapters/database-adapter.ts`

`DatabaseAdapter` methods implemented by adapters:

- `testConnection(): Promise<{ ok: boolean; version: string; latencyMs: number }>`
- `discoverDatabases(includeTemplates?: boolean): Promise<DatabaseInfo[]>`
- `getSchemas(database): Promise<SchemaInfo[]>`
- `getTables(database, schema): Promise<TableInfo[]>`
- `getSchemaObjects(database, schema): Promise<SchemaObjectsInfo>` (tables, views, functions, procedures, sequences, types)
- `getColumns(database, schema, table): Promise<ColumnMetadata[]>`
- `getTableDetails(database, schema, table)` (columns + indexes + foreign keys + constraints / DDL depending on adapter)
- `executeQuery(database, sql, schema?): Promise<BackendQueryResult>` (adapter direct path; API execution uses `execution-manager`)
- `createObject(input: CreateObjectInput)`
- `renameObject(input: RenameObjectInput)`
- `dropObject(input: DropObjectInput)`
- `truncateTable(database, schema, table)`
- `getObjectProperties(object: DatabaseObjectRef)`
- `generateDDL(object: DatabaseObjectRef)`

Shared helper exports:

```ts
export function quotePgIdent(ident: string): string   // "name" with doubled internal quotes
export function quoteMysqlIdent(ident: string): string // `name` with doubled internal backticks
```

## Adapter Selection and Pooling — `lib/database/connection-manager.ts`

Global state is stored on `globalThis.__datagripDbStore` (typed `configs`, `pgPools`, `mysqlPools` maps) so Next.js dev hot reloads reuse it. This is per-process memory: server restart or a multi-instance deployment loses live configs and pools.

- `registerConnectionConfig(config, sessionId)` stores `{ config, sessionId }` under `config.id`.
- `getConnectionConfig(id, sessionId?)` returns `undefined` if missing; if `sessionId` is supplied and differs from `entry.sessionId`, throws `"Unauthorized: connection does not belong to the active session."`. Routes must pass `sessionId`.
- `removeConnectionConfig(id, sessionId?)` checks ownership, deletes config, and closes all pools for that connection id.
- `getPgPool(config, database)`: key `${config.id}::${database}`, `pg.Pool` with `max: 6`, `idleTimeoutMillis: 60_000`, `connectionTimeoutMillis: 8_000`, `statement_timeout: 30_000`. SSL `disable` → `false`, otherwise `{ rejectUnauthorized: sslMode === "verify-full" || sslMode === "verify-ca" }`.
- `getMysqlPool(config, database?)`: key `${config.id}::${database ?? "__root__"}`, `mysql.createPool` with `connectionLimit: 6`, `connectTimeout: 8_000`, same SSL mapping, `allowPublicKeyRetrieval: config.sslMode === "disable"`. No `multipleStatements` option.
- `closePoolsForDatabase(connectionId, database)` closes both PG and MySQL pools for that key (used by PG `dropObject` database path).
- `closePoolsForConnection(connectionId)` closes every pool whose key starts with `${connectionId}::`.
- `getAdapterForConfig(config)`: `postgresql` → `PostgresAdapter`; `mysql`/`mariadb` → `MysqlAdapter`; otherwise throws `Backend adapter for engine "<engine>" is not configured yet.`

By convention: use `pool.query`/pool connection via these manager functions; do not instantiate pools in routes or components.

## `PostgresAdapter` — `lib/database/adapters/postgres-adapter.ts`

- `testConnection`: `SELECT version()`; latency measured with `performance.now()`. Version is reported from PostgreSQL.
- `discoverDatabases`: queries `pg_database`; filters templates unless `includeTemplates`; returns name, owner, encoding, allowConnect, isTemplate, size.
- `getSchemas`: queries schemas for the database, marks system schemas.
- `getTables`, `getSchemaObjects`: queries `pg_class`/`pg_namespace` for tables with row estimates/sizes and views/routines/sequences/types; routine/sequence/type details are queried as available in source. JSON parse errors on routine definitions are handled defensively where present.
- `getColumns`: queries `information_schema`/`pg_attribute` with types, nullability, defaults, PK/FK flags, referenced table/column, comments.
- `getTableDetails`: returns columns, indexes, constraints, and `foreignKeys: []` (empty — see [`known-gaps.md`](./known-gaps.md)).
- `executeQuery`: sets `search_path` when schema given, executes, maps rows via `toCellValue` (Date → ISO string, objects → `JSON.stringify`), returns `columns` with PG type OID strings, rows, rowCount, affectedRows, executionTimeMs, statusMessage for commands with zero rows.
- `createObject`: database `CREATE DATABASE`, schema `CREATE SCHEMA`, table `CREATE TABLE` with quoted columns, types, `NOT NULL`, `PRIMARY KEY`. Uses identifier quoting.
- `renameObject`: `ALTER DATABASE ... RENAME TO`, schema/table/column variants using quoted identifiers.
- `dropObject`: schema/table/view/column/database paths. **Database guard**: if `input.kind === "database"` and `input.name === this.config.database`, throws `Cannot drop the active initial/maintenance database "<name>". Connect via another maintenance database (e.g. "postgres") first.` Then `DROP DATABASE ...` with optional `CASCADE`. Database drop also closes pools for that database.
- `truncateTable`: `TRUNCATE TABLE "schema"."table";`.
- `getObjectProperties` / `generateDDL`: implement datasource/database/schema/table/view/column properties and DDL text as present in source; unsupported refs return descriptive errors.

## `MysqlAdapter` — `lib/database/adapters/mysql-adapter.ts`

Shares `mysql2/promise` for both `mysql` and `mariadb` engines.

- `testConnection`: `SELECT VERSION() AS version`.
- `discoverDatabases`: `SHOW DATABASES` / information_schema; ignores `includeTemplates` behavior.
- `getSchemas(database)`: returns single schema entry(s) as implemented; schema semantics map to databases in MySQL.
- `getTables`, `getSchemaObjects`: queries `information_schema.tables`/`views`; functions/procedures/sequences/types are returned as empty arrays (narrower than PG).
- `getColumns`, `getTableDetails`: columns via information_schema; `getTableDetails` returns columns only (no indexes/FKs/constraints), and `dataType` on query results is `"mysql"`.
- `executeQuery`: queries through the pool; `SELECT`-like arrays map rows; OK packets become a single `status` row (`OK (<affectedRows> rows affected)`). `schema` parameter is not used to set a default schema; callers pass databases as schemas/table prefixes as implemented.
- `createObject`: database (`CREATE DATABASE`), schema/table paths with backtick quoting; `renameObject`/`dropObject`/`truncateTable` cover the cases present in source. MariaDB-specific differences are not branched here beyond engine value.
- `getObjectProperties`/`generateDDL`: narrower than PostgreSQL; use `SHOW CREATE TABLE`-style paths as implemented.

When extending MySQL support, verify against both MySQL 8.4 and MariaDB 11 fixtures in `docker-compose.test.yml`.

## Execution Manager — `lib/database/execution-manager.ts`

Global state on `globalThis.__datagripExecStore`: `activeQueries: Map<string, ActiveQueryEntry>`, `transactions: Map<string, ManagedTransaction>`.

`ActiveQueryEntry`: `executionId`, `sessionId`, `connectionId`, `database`, `engine` (`postgresql | mysql | mariadb`), `backendPid?`, `mysqlThreadId?`, `cancelled`, `config`.

`executeManagedQuery({ config, sessionId, database, schema, sql, executionId?, transactionId?, timeoutMs? })`:

- If `transactionId`: looks up transaction; requires `tx.sessionId === sessionId` and `tx.connectionId === config.id`; runs `runOnPinnedTransaction`. For PostgreSQL in a transaction, optional `SET LOCAL statement_timeout = <ms>`. MySQL transaction path does not apply `max_execution_time`.
- Non-transaction PostgreSQL: acquires pool client, reads `pg_backend_pid()` into `backendPid`, registers in `activeQueries`, applies `${Math.floor(timeoutMs)}` via `SET LOCAL statement_timeout` and `SET statement_timeout` (numeric interpolation, only if `timeoutMs >= 500`), sets `search_path` with `quotePgIdent(schema)`, runs SQL, maps results. On catch, if entry marked `cancelled`, throws `"Query cancelled by user."`. `finally` deletes active entry and releases client.
- Non-transaction MySQL/MariaDB: gets pool connection, captures `conn.threadId`, registers `activeQueries`, applies `SET SESSION max_execution_time = ${Math.floor(timeoutMs)}` **only when `config.engine === "mysql"`** (MariaDB does not use `max_execution_time`), runs `conn.query(sql)`, maps array results or OK packet. Same cancel catch and release behavior.
- Unsupported engines throw.

`cancelActiveQuery(executionId, sessionId)`:

- Missing entry → `{ ok: false, message: "Query already completed or not found." }`.
- Wrong session → throws `"Unauthorized: cannot cancel another session's query."`.
- Marks `entry.cancelled = true` **before** issuing backend cancel.
- PostgreSQL with `backendPid`: `pool.query("SELECT pg_cancel_backend($1)", [pid])` → `{ ok: true, message: "Cancelled PostgreSQL backend PID <pid>" }`.
- MySQL/MariaDB with `mysqlThreadId`: `pool.query("KILL QUERY ?", [threadId])` → `{ ok: true, message: "Cancelled MySQL thread <id>" }`.
- If no backend id: `{ ok: false, message: "Backend process ID unavailable for cancellation." }`.

Transactions:

- `beginManagedTransaction({ config, sessionId, database, schema })`: id `tx-<crypto.randomUUID()>`.
  - PostgreSQL: acquires pool client, optionally `SET search_path TO <quoted schema>, public;`, `BEGIN;`; timer at 10 minutes calls `rollbackManagedTransaction`.
  - MySQL/MariaDB: acquires pool connection, `beginTransaction()`; same 10-minute timer.
  - Stored in `transactions` with `status: "active"`, `createdAt`, and `pgClient`/`mysqlConn`.
- `commitManagedTransaction(txId, sessionId)`: requires active tx and matching `sessionId` (`"Unauthorized transaction access."`); clears timer, commits and releases client/connection, sets status committed, deletes from map in `finally`.
- `rollbackManagedTransaction(txId, sessionId)`: same ownership check; rolls back, releases, sets status rolled_back, deletes.
- Pinned connections are never released until commit/rollback/cleanup; do not return a pool client without going through these functions.

## Explain Parsing — `lib/database/explain-parser.ts`

`parseExplainRows` accepts PostgreSQL JSON (`[{ Plan: { ... } }]`, builds tree with `plan-<path>` node ids) and MySQL/MariaDB JSON plan rows (root id `mysql-root`), extracting operation, relation, startup/total cost, planned rows/width, actual time/rows/loops, filter, index name, and children. `ExplainPlanView` renders the tree plus node properties.

## Engine Differences to Preserve

| Concern | PostgreSQL | MySQL | MariaDB |
| --- | --- | --- | --- |
| Driver option | `pg` Pool `statement_timeout` | `mysql2` pool, `allowPublicKeyRetrieval` on disable SSL | Same pool as MySQL |
| Identifier quote | `"name"` | `` `name` `` | `` `name` `` |
| Placeholder | `$1, $2, ...` | `?` | `?` |
| Schema selection | `SET search_path TO <schema>, public;` (quoted) | No `search_path`; database-qualified names | Same as MySQL |
| Query timeout | `SET [LOCAL] statement_timeout = <n>` | `SET SESSION max_execution_time = <n>` (numeric ms) | Not applied in execution-manager |
| Cancel | `pg_cancel_backend($1)` | `KILL QUERY ?` | `KILL QUERY ?` |
| EXPLAIN wrapper | `EXPLAIN (FORMAT JSON)` / `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` | `EXPLAIN FORMAT=JSON` / `EXPLAIN ANALYZE` | Same as MySQL |
| Multi-statement | standard `pg` query can contain multiple statements in some paths | not enabled (`multipleStatements` off) | same as MySQL |
| Metadata depth | tables/views/functions/procedures/sequences/types, indexes, constraints; FKs currently empty in details | tables/views/columns, narrower objects; getTableDetails columns only | same as MySQL |
| Drop maintenance DB guard | enforced in adapter | not equivalent/implemented | not implemented |

## Changes in This Layer

- Any new adapter must implement `DatabaseAdapter`, be registered in `getAdapterForConfig`, and have engine-specific behavior tested against real databases.
- Never bypass `getConnectionConfig`/ownership checks, and never add global mutable state outside `globalThis` maps.
- Keep timeouts numeric after `Math.floor` (no string interpolation of untrusted input); keep identifiers quoted and values parameterized.
- Update [`api-contracts.md`](./api-contracts.md) and tests when the interface changes.
