# API Contracts

All application APIs live under `app/api/db/`. Route handlers run in Node runtime, use `NextRequest`-style `Request`, and return JSON via `NextResponse.json`. Success bodies are `{ ok: true, ...payload }` (except cancel, see below); errors are `{ ok: false, error: string }`.

## Cross-Cutting Pipeline

Every route handler follows this order:

1. `verifyCsrfOrigin(request)` — if both `Origin` and `Host` headers are present, `new URL(origin).host` must equal `Host`. Invalid or mismatched origin throws.
2. `getOrCreateSessionId()` — reads cookie `datagrip_session`; valid if length ≥ 16; otherwise generates `crypto.randomUUID()`. A new session ID is only attached to a response by `attachSessionCookie()` in the connections route; other routes rely on the cookie already existing or will not persist a new one. New session cookies are `httpOnly`, `sameSite: strict`, `path: /`, `secure` in production.
3. `parseJsonWithLimit(request)` — caps body at 2 MB (`Content-Length` check plus `text.length` check) before `JSON.parse`.
4. Zod validation with the schemas in `lib/database/api-security.ts` (or route-local schemas).
5. Connection lookup with `getConnectionConfig(connectionId, sessionId)`; cross-session access throws.
6. Domain operation; errors are returned through `sanitizeDbError(error)` which redacts URL credentials (`postgresql://***:***@`) and `password=...` values.
7. Most errors return HTTP 400. Missing/inactive connection returns 404 on discover, objects, query, transaction begin, grid-edit. `DELETE /api/db/connections` returns 403 on errors.

There is no auth layer beyond the session cookie; this is a local/single-user IDE. Do not expose it on untrusted networks without adding authentication. `validateHostPolicy` blocks metadata IPs/hostnames and (in production, unless `ALLOW_ANY_DB_HOST=true`) allows only `localhost`, `127.0.0.1`, `::1`, and hosts from `ALLOWED_DB_HOSTS`. It does **not** resolve DNS or inspect IPv6 private ranges.

## `POST /api/db/connections` — `app/api/db/connections/route.ts`

Request schema `connectionActionSchema`:

```json
{
  "action": "test | connect | disconnect",
  "config": {
    "id": "string 1..128",
    "name": "string 1..128",
    "engine": "postgresql | mysql | mariadb | sqlite | mssql | mongodb",
    "host": "string 1..255",
    "port": 5432,
    "database": "string 1..128",
    "username": "string 1..128",
    "password": "optional string <=512",
    "sslMode": "disable | require | verify-ca | verify-full",
    "connectionUrl": "optional string <=1024"
  }
}
```

Behavior:

- `disconnect`: removes the server config and pools for the session, returns `{ ok: true }`.
- Otherwise: `resolveConfigWithUrl` merges `connectionUrl` (protocol map `postgres`/`postgresql`→`postgresql`, `mysql`→`mysql`, `mariadb`→`mariadb`; explicit config fields take precedence; defaults port 5432/3306 and database `postgres`). Blank password falls back to a previously registered config password for the same id/session.
- `validateHostPolicy(merged.host)`, then `getAdapterForConfig` (throws for unsupported engines), then `adapter.testConnection()`.
- `test`: returns `{ ok: true, version, latencyMs }` without registering.
- `connect`: `registerConnectionConfig(merged, sessionId)` and returns `{ ok: true, version, latencyMs, initialDatabase: { name, owner, encoding, allowConnect: true, isTemplate: false } }`.
- Attaches the session cookie when the request created a new session.

`DELETE /api/db/connections?id=<connectionId>` — removes a config and closes its pools for that session. Returns `{ ok: true }` even if id is missing; errors (including cross-session ownership) return 403. The client delete flow should be guarded by confirmation.

## `POST /api/db/discover` — `app/api/db/discover/route.ts`

Request schema `discoverRequestSchema`:

```json
{
  "connectionId": "string",
  "action": "databases | schemas | schemaObjects | columns | properties | ddl",
  "database": "optional string",
  "schema": "optional string",
  "table": "optional string",
  "includeTemplates": "optional boolean",
  "object": {
    "type": "datasource|database|schema|table|view|function|procedure|sequence|type|column",
    "database": "optional",
    "schema": "optional",
    "table": "optional",
    "name": "string"
  }
}
```

Responses:

| `action` | Required extra fields | Response payload |
| --- | --- | --- |
| `databases` | none | `databases: DatabaseInfo[]` (`includeTemplates` passed to adapter; MySQL adapter ignores it) |
| `schemas` | `database` | `schemas: SchemaInfo[]` |
| `schemaObjects` | `database`, `schema` | `objects: SchemaObjectsInfo` |
| `columns` | `database`, `schema`, `table` | `details` from `adapter.getTableDetails(...)` in `stores/connection-store.ts` this populates columns/indexes/FKs/constraints |
| `properties` | `object` | `properties: ObjectProperties` |
| `ddl` | `object` | `ddl: string` |

## `POST /api/db/objects` — `app/api/db/objects/route.ts`

Request schema `objectsRequestSchema` (Zod discriminated union on `operation`):

- `create` with `input` discriminated on `kind`:
  - `database`: `{ name }`
  - `schema`: `{ database, name }`
  - `table`: `{ database, schema, name, columns?: { name, type, nullable, primaryKey? }[] }`
- `rename` with `input`: `{ kind: "database" | "schema" | "table" | "column", database, schema?, table?, oldName, newName }`
- `drop` with `input`: `{ kind: "database" | "schema" | "table" | "view" | "column", database, schema?, table?, name, cascade? }`
- `truncate` with top-level `{ connectionId, operation: "truncate", database, schema, table }`

Success: `{ ok: true }`. Support differs by adapter — see [`database-layer.md`](./database-layer.md). PostgreSQL `dropObject` blocks dropping the configured initial/maintenance database and throws with an instruction to connect via another maintenance database. The client requires typed confirmation in `DropDatabaseDialog` and confirm dialogs for other destructive operations.

## `POST /api/db/query` — `app/api/db/query/route.ts`

Request schema `queryRequestSchema`:

```json
{
  "connectionId": "string",
  "database": "string",
  "schema": "optional string <=128",
  "sql": "string 1..500000",
  "executionId": "optional string <=128",
  "transactionId": "optional string <=128",
  "timeoutMs": "optional int 500..300000"
}
```

Returns `{ ok: true, result: BackendQueryResult }`. `result` has `columns: { name, dataType }[]`, `rows: RowRecord[]`, `rowCount`, optional `affectedRows`, `executionTimeMs`, optional `statusMessage`. Handled by `executeManagedQuery` (`lib/database/execution-manager.ts`). If `transactionId` is provided, the query runs on that pinned connection after session and connection-id verification. MySQL returns a synthetic single-row `status` result for non-`SELECT` statements (OK packet). Multi-statement SQL is not enabled in MySQL pools.

## `POST /api/db/query/cancel` — `app/api/db/query/cancel/route.ts`

Local schema: `{ executionId: string 1..128 }`. Returns the direct result of `cancelActiveQuery(executionId, sessionId)`:

- `{ ok: true, message: "Cancelled PostgreSQL backend PID <pid>" }` or `"Cancelled MySQL thread <id>"`.
- `{ ok: false, message: "Query already completed or not found." }` or `"Backend process ID unavailable for cancellation."` — still HTTP 200.
- Cross-session cancel throws and returns HTTP 400 `{ ok: false, error }` (`"Unauthorized: cannot cancel another session's query."`).

The client `stopExecution` always aborts its request first, then calls this endpoint. Preserve confirmation/UX intent before calling cancel proactively.

## `POST /api/db/transaction` — `app/api/db/transaction/route.ts`

Local schema discriminated on `action`:

- `begin`: `{ action: "begin", connectionId, database, schema? }` → `{ ok: true, transactionId: "tx-<uuid>", createdAt }`. 404 if connection missing.
- `commit`: `{ action: "commit", transactionId }` → `{ ok: true, status: "committed" }`.
- `rollback`: `{ action: "rollback", transactionId }` → `{ ok: true, status: "rolled_back" }`.

Commit/rollback verify `tx.sessionId === sessionId` and reject missing/inactive transactions. Transactions auto-rollback after 10 minutes via a server timer.

## `POST /api/db/grid-edit` — `app/api/db/grid-edit/route.ts`

Request schema:

```json
{
  "connectionId": "string",
  "database": "string",
  "schema": "string",
  "table": "string",
  "operations": [
    { "type": "update", "pkValues": { "col": "string|number|boolean|null" }, "changes": { "col": "..." } },
    { "type": "insert", "values": { "col": "..." } },
    { "type": "delete", "pkValues": { "col": "..." } }
  ]
}
```

Rules enforced server-side:

- 1–500 operations.
- Loads live columns via `adapter.getColumns(database, schema, table)`; returns 404 if table has no columns.
- If any operation is `update` or `delete` and the table has no primary-key column, returns 400 `"Table ... has no primary key. Updates and deletes require a primary key."`.
- Column names in operations must be present in live columns (unknown columns ignored/filtered); values are parameterized (`$n` for PG, `?` for MySQL); identifiers quoted via `quotePgIdent`/`quoteMysqlIdent`; PK values form the `WHERE` clause.
- All operations run inside a transaction (`BEGIN`/`ROLLBACK` on error, `COMMIT` on success) using a pool client/pool connection.
- Success: `{ ok: true, appliedCount }`.

The client sends staged operations from `DataGrid`, then re-runs the original query. Import uses this same endpoint with up to 500 insert operations.

## Error Handling and Client Expectations

- Client helpers generally check `res.ok` and `data.ok`, showing `data.error` through `toast.error` or store message arrays.
- Preserve `{ ok: false, error }` shape and sanitized messages. Do not return raw driver errors.
- Do not return HTTP 200 with a fabricated success for mutating operations. `cancelActiveQuery` is the only endpoint returning `ok: false` with HTTP 200 on a normal outcome.
- When adding a route or action: extend Zod schemas with explicit bounds, reuse `verifyCsrfOrigin`/`getOrCreateSessionId`/`parseJsonWithLimit`/`sanitizeDbError`/session-checked connection lookup, and update this document plus [`database-safety.md`](./database-safety.md).
