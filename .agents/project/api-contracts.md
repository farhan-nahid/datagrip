# API Contracts

All application APIs live under `app/api/db/`. Route handlers run in Node runtime, use `NextRequest`-style `Request`, and return JSON via `NextResponse.json`. Success bodies are `{ ok: true, ...payload }` (except cancel, see below); errors are `{ ok: false, error: string }`.

## Cross-Cutting Pipeline

Every route handler follows this order:

1. `verifyCsrfOrigin(request)` — requires a valid `Host` and a valid non-`null` same-scheme/same-host `Origin` on every mutation request. Rejects missing/malformed/credentialed/path-bearing/wildcard origins, cross-origin/cross-scheme, `Sec-Fetch-Site` other than `same-origin`/`none`, and invalid/missing Host.
2. `getOrCreateSessionId()` — validates cookie `datagrip_session` against `/^[A-Za-z0-9._-]{16,128}$/`; otherwise generates `crypto.randomUUID()`. A new session ID is only attached to a response by `attachSessionCookie()` in the connections route; other routes rely on the cookie already existing or will not persist a new one. New session cookies are `httpOnly`, `sameSite: strict`, `path: /`, `secure` in production.
3. `assertSupportedDeploymentTopology()` — fails closed with `"Unsupported deployment topology..."` (HTTP 503) when `DATAGRIP_DEPLOYMENT_MODE` is not `single`/`single-instance` (unset defaults to single).
4. `parseJsonWithLimit(request)` — validates `Content-Length` when present, enforces 2 MB UTF-8 byte cap before parsing, rejects empty bodies, and maps malformed JSON to `"Invalid JSON request body."`.
5. Zod validation with bounded schemas in `lib/database/api-security.ts` (or route-local schemas).
6. Connection lookup with `getConnectionConfig(connectionId, sessionId)`; cross-session access throws `"Unauthorized..."`.
7. Domain operation; errors are returned through `sanitizeDbError(error)` which redacts URL credentials (`postgresql://***:***@`) and `password=...` values.
8. Error status mapping via `getApiErrorStatus`: unsupported deployment topology → 503; unauthorized → 403; stale/modified-by-another-session → 409; not active/not found → 404; otherwise 400. Grid-edit uses `GridEditError.status` where specified. `DELETE /api/db/connections` returns 403 on errors.

There is no auth layer beyond the anonymous session cookie; this is a local/single-user IDE. Do not expose it on untrusted networks without authentication. Host connections use `resolveAndValidateHost` (`lib/database/host-policy.ts`) before adapter use: literal IPs and every DNS answer are classified and validated, mixed public/private answers rejected, metadata endpoints always blocked, private/loopback ranges blocked unless explicitly allowlisted, and one validated address/family is pinned into the config for the pool connection. In production (`NODE_ENV=production`), public hosts are allowed only when listed in `ALLOWED_DB_HOSTS` unless `ALLOW_ANY_DB_HOST=true`. Horizontal scaling is unsupported: configs/pools/queries/transactions are process-local.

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
- `resolveAndValidateHost(merged.host)` validates and resolves via DNS, returning `pinnedAddress`/`pinnedFamily`; merged config carries `resolvedAddress`/`resolvedFamily` into the connection manager. Then `getAdapterForConfig` (throws for unsupported engines) and `adapter.testConnection()`.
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
- `{ ok: false, message: "Query already completed or not found." }`, `"Backend process ID unavailable for cancellation."`, `"PostgreSQL did not accept cancellation for backend PID <pid> (query may have already completed)."` or `"Failed to cancel query: ..."` — still HTTP 200 for these normal cancellation outcomes.
- Cross-session cancel throws and returns `getApiErrorStatus` (403) `{ ok: false, error }` (`"Unauthorized: cannot cancel another session's query."`).
- Cancellation is truthful: if backend cancel was accepted, the entry is marked `cancelled` and success is reported consistently even if query cleanup races. A query is mapped to `"Query cancelled by user."` only for explicit user cancellation; PostgreSQL `statement_timeout` SQLSTATE 57014 remains a timeout, not user cancel.

The client `stopExecution` always aborts its request first, then calls this endpoint. Preserve confirmation/UX intent before calling cancel proactively.

## `POST /api/db/transaction` — `app/api/db/transaction/route.ts`

Local schema discriminated on `action`:

- `begin`: `{ action: "begin", connectionId, database, schema? }` → `{ ok: true, transactionId: "tx-<uuid>", createdAt }`. 404 if connection missing.
- `commit`: `{ action: "commit", transactionId }` → `{ ok: true, status: "committed" }`.
- `rollback`: `{ action: "rollback", transactionId }` → `{ ok: true, status: "rolled_back" }`.

Commit/rollback verify `tx.sessionId === sessionId` (403 on cross-session) and reject missing/inactive transactions (404). PostgreSQL `COMMIT` of an aborted transaction returns command `ROLLBACK` and is surfaced as a failure, not `"committed"`. Transactions auto-rollback after 10 minutes idle via a server timer (`unref`ed); any transaction activity resets the timer. Disconnecting a connection rolls back its transactions. Connection-loss errors destroy the pinned client/connection and remove the transaction. Pinned clients are never released while a transaction is open.

## `POST /api/db/grid-edit` — `app/api/db/grid-edit/route.ts`

Request schema:

```json
{
  "connectionId": "string",
  "database": "string",
  "schema": "string",
  "table": "string",
  "operations": [
    { "type": "update", "pkValues": { "col": "string|number|boolean|null" }, "changes": { "col": "..." }, "expectedValues": { "col": "..." } },
    { "type": "insert", "values": { "col": "..." } },
    { "type": "delete", "pkValues": { "col": "..." }, "expectedValues": { "col": "..." } }
  ]
}
```

`expectedValues` is optional for update/delete (browser `DataGrid` sends it for changed columns and all row columns on delete). Cell values allow finite number, string, boolean, or null.

Rules enforced server-side:

- 1–500 operations; table/columns loaded via `adapter.getColumns(database, schema, table)` (404 if no columns).
- Update/delete require a primary key; composite PKs are supported. If table has no PK, returns 400 `"Table ... has no primary key. Updates and deletes require a primary key."`.
- Every operation is validated and SQL built before opening the transaction, so invalid batches execute nothing. Invalid columns in `values`/`changes`/`pkValues`/`expectedValues` are explicitly rejected (400) listing invalid and known columns; `pkValues` may only contain PK columns and must include every PK with non-null values (composite keys fully covered). Empty changes/values are rejected.
- Values are parameterized (`$n` for PG; `?` for MySQL, `CAST(? AS JSON)` for MySQL `json` columns only — not MariaDB); identifiers quoted via `quotePgIdent`/`quoteMysqlIdent`. Value coercion handles NULL, JSON/JSONB, dates/timestamps (normalizes ISO `T` forms), decimals, booleans (MySQL tinyint/bit), and binary (`0x...`/`\x...` hex → bytes). PG null-safe expectations use `IS NOT DISTINCT FROM`; MySQL uses `<=>`.
- All operations execute atomically in one transaction on a pinned client/connection; rollback on any error. Updates/deletes matching 0 rows return HTTP 409 (`"Row is stale or was modified/deleted by another session (... matched 0 rows). Batch rolled back."`); >1 rows or inserts not affecting exactly 1 row fail and roll back. Connection is destroyed rather than pooled after failure.
- Success: `{ ok: true, appliedCount, affectedRows, results: [{ index, type, affectedRows }] }`.
- Errors: 400 validation/DB errors, 403 cross-session, 404 missing connection/table, 409 stale. Sanitized via `sanitizeDbError`.

The client sends staged operations from `DataGrid`, then re-runs the original query. Import uses this same endpoint with up to 500 insert operations. The UI re-locates rows by PK after re-query because PostgreSQL heap order may change.

## Error Handling and Client Expectations

- Client helpers generally check `res.ok` and `data.ok`, showing `data.error` through `toast.error` or store message arrays.
- Preserve `{ ok: false, error }` shape and sanitized messages. Do not return raw driver errors.
- Do not return HTTP 200 with a fabricated success for mutating operations. `cancelActiveQuery` is the only endpoint returning `ok: false` with HTTP 200 on normal cancellation outcomes (already completed, unavailable backend ID, rejected cancel).
- When adding a route or action: extend Zod schemas with explicit bounds, reuse `verifyCsrfOrigin`/`getOrCreateSessionId`/`parseJsonWithLimit`/`sanitizeDbError`/session-checked connection lookup, and update this document plus [`database-safety.md`](./database-safety.md).
