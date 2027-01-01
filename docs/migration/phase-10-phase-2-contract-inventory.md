# Phase 10 — Phase 2 Contract Inventory

**Date**: 2026-12-25
**Branch**: `staging`
**Source of Truth**: `apps/web/app/api/db/*`, `apps/web/lib/database/api-security.ts`, `apps/web/lib/database/adapters/database-adapter.ts`, `apps/web/types/database.ts`

---

## 1. Common Response & Error Conventions

- **Success Envelope**: `{ ok: true, ...payload }`
- **Error Envelope**: `{ ok: false, error: string }`
- **Error Status Mapping** (`getApiErrorStatus` + `GridEditError`):
  - `503`: Unsupported deployment topology (`DATAGRIP_DEPLOYMENT_MODE` not `single`/`single-instance`)
  - `403`: `Unauthorized` (session does not own connection/transaction/query)
  - `404`: `not active` / `not found` (inactive connection, missing table, unknown transaction)
  - `409`: `stale` / `modified by another session` (grid-edit optimistic concurrency mismatch)
  - `400`: Zod validation errors, CSRF origin errors, JSON parse/size (>2 MB) errors, SQL/DB errors
- **Shared Primitive Types**:
  - `DatabaseEngine`: `"postgresql" | "mysql" | "mariadb" | "sqlite" | "mssql" | "mongodb"`
  - `SslMode`: `"disable" | "require" | "verify-ca" | "verify-full"`
  - `CellValue`: `string | number | boolean | null`
  - `RowRecord`: `Record<string, CellValue>`

---

## 2. Endpoint Contract Inventory

### 2.1 `POST /api/db/connections` & `DELETE /api/db/connections`

- **Source**: `apps/web/app/api/db/connections/route.ts`, `apps/web/lib/database/api-security.ts`
- **Request (`POST`)**: `connectionActionSchema`
  - `action`: `"test" | "connect" | "disconnect"` (required)
  - `config`: `connectionConfigSchema` (required)
    - `id`: `string` (min 1, max 128, required)
    - `name`: `string` (min 1, max 128, required)
    - `engine`: `DatabaseEngine` (required)
    - `host`: `string` (min 1, max 255, required)
    - `port`: `number` (int, 0–65535, required)
    - `database`: `string` (min 1, max 128, required)
    - `username`: `string` (min 1, max 128, required)
    - `password`: `string` (max 512, optional)
    - `sslMode`: `SslMode` (required)
    - `connectionUrl`: `string` (max 1024, optional)
- **Request (`DELETE`)**:
  - Query param `id`: non-empty string (required)
- **Response (`POST`)**:
  - `disconnect`: `{ ok: true }`
  - `test`: `{ ok: true, version: string, latencyMs: number }`
  - `connect`: `{ ok: true, version: string, latencyMs: number, initialDatabase: { name: string, owner: string, encoding: string, allowConnect: boolean, isTemplate: boolean } }` (no passwords or secrets returned)
- **Response (`DELETE`)**: `{ ok: true }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/connection-store.ts` (`connectLiveServer`, `deactivateConnection`, `deleteConnection`)
  - `apps/web/components/connections/connection-dialog.tsx` (`testConnection`)

---

### 2.2 `POST /api/db/discover`

- **Source**: `apps/web/app/api/db/discover/route.ts`, `apps/web/lib/database/api-security.ts`
- **Request**: `discoverRequestSchema`
  - `connectionId`: `string` (min 1, max 128, required)
  - `action`: `"databases" | "schemas" | "schemaObjects" | "columns" | "properties" | "ddl"` (required)
  - `database`: `string` (max 128, optional; required by route for `schemas`, `schemaObjects`, `columns`)
  - `schema`: `string` (max 128, optional; required by route for `schemaObjects`, `columns`)
  - `table`: `string` (max 128, optional; required by route for `columns`)
  - `includeTemplates`: `boolean` (optional)
  - `object`: `databaseObjectRefSchema` (optional; required by route for `properties`, `ddl`)
    - `type`: `"datasource" | "database" | "schema" | "table" | "view" | "function" | "procedure" | "sequence" | "type" | "column"`
    - `database?: string`, `schema?: string`, `table?: string`, `name: string` (min 1, max 128)
- **Responses**:
  - `databases`: `{ ok: true, databases: DatabaseInfo[] }`
  - `schemas`: `{ ok: true, schemas: SchemaInfo[] }`
  - `schemaObjects`: `{ ok: true, objects: SchemaObjectsInfo }`
  - `columns`: `{ ok: true, details: TableDetails }` (`columns`, `indexes`, `foreignKeys`, `constraints`)
  - `properties`: `{ ok: true, properties: ObjectProperties }`
  - `ddl`: `{ ok: true, ddl: string }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `404`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/connection-store.ts` (`fetchAvailableDatabases`, `loadSchemas`, `loadSchemaObjects`, `loadTableColumns`)
  - `apps/web/components/database-explorer/database-selector-popover.tsx`
  - `apps/web/components/database-explorer/dialogs/explorer-dialogs.tsx`
  - `apps/web/components/database-explorer/context-menu/database-context-menu.tsx`

---

### 2.3 `POST /api/db/objects`

- **Source**: `apps/web/app/api/db/objects/route.ts`, `apps/web/lib/database/api-security.ts`
- **Request**: `objectsRequestSchema` (discriminated union on `operation`)
  - `create`: `{ connectionId, operation: "create", input: CreateObjectInput }` (`kind: "database" | "schema" | "table"`)
  - `rename`: `{ connectionId, operation: "rename", input: RenameObjectInput }` (`kind: "database" | "schema" | "table" | "column"`, `database`, `schema?`, `table?`, `oldName`, `newName`)
  - `drop`: `{ connectionId, operation: "drop", input: DropObjectInput }` (`kind: "database" | "schema" | "table" | "view" | "column"`, `database`, `schema?`, `table?`, `name`, `cascade?`)
  - `truncate`: `{ connectionId, operation: "truncate", database, schema, table }`
- **Response**: `{ ok: true }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `404`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/connection-store.ts` (`createDatabase`, `renameDatabase`, `dropDatabase`, `createSchema`, `renameSchema`, `dropSchema`, `createTable`, `renameTable`, `dropTable`, `truncateTable`, `dropView`, `renameColumn`, `dropColumn`)

---

### 2.4 `POST /api/db/query`

- **Source**: `apps/web/app/api/db/query/route.ts`, `apps/web/lib/database/api-security.ts`
- **Request**: `queryRequestSchema`
  - `connectionId`: `string` (min 1, max 128, required)
  - `database`: `string` (min 1, max 128, required)
  - `schema`: `string` (max 128, optional)
  - `sql`: `string` (min 1, max 500_000, required)
  - `executionId`: `string` (max 128, optional)
  - `transactionId`: `string` (max 128, optional)
  - `timeoutMs`: `number` (int, min 500, max 300_000, optional)
  - `limit`: `number` (int, min 1, max 100_000, optional)
  - `offset`: `number` (int, min 0, max 1_000_000_000, optional)
- **Response**: `{ ok: true, result: BackendQueryResult }`
  - `columns: QueryResultColumn[]`, `rows: RowRecord[]`, `rowCount: number`, `affectedRows?: number`, `executionTimeMs: number`, `statusMessage?: string`, `limit?: number`, `offset?: number`, `hasMore?: boolean`, `truncated?: boolean`, `paginated?: boolean`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `404`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/editor-store.ts` (`runQuery`, `loadResultPage`)
  - `apps/web/components/database-explorer/dialogs/table-designer-dialog.tsx`

---

### 2.5 `POST /api/db/query/cancel`

- **Source**: `apps/web/app/api/db/query/cancel/route.ts`
- **Request**: `cancelQueryRequestSchema`
  - `executionId`: `string` (min 1, max 128, required)
- **Response**: `{ ok: boolean, message: string }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/editor-store.ts` (`stopExecution`)

---

### 2.6 `POST /api/db/transaction`

- **Source**: `apps/web/app/api/db/transaction/route.ts`
- **Request**: `transactionRequestSchema` (discriminated union on `action`)
  - `begin`: `{ action: "begin", connectionId: string (1..128), database: string (1..128), schema?: string (..128) }`
  - `commit`: `{ action: "commit", transactionId: string (1..128) }`
  - `rollback`: `{ action: "rollback", transactionId: string (1..128) }`
- **Response**:
  - `begin`: `{ ok: true, transactionId: string, status: "active" }`
  - `commit`: `{ ok: true, status: "committed" }`
  - `rollback`: `{ ok: true, status: "rolled_back" }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `404`, `503`)
- **Frontend Consumers**:
  - `apps/web/stores/editor-store.ts` (`beginTransaction`, `commitTransaction`, `rollbackTransaction`)

---

### 2.7 `POST /api/db/grid-edit`

- **Source**: `apps/web/app/api/db/grid-edit/route.ts`
- **Request**: `gridEditRequestSchema`
  - `connectionId`: `string` (min 1, max 128, required)
  - `database`: `string` (min 1, max 128, required)
  - `schema`: `string` (min 1, max 128, required)
  - `table`: `string` (min 1, max 128, required)
  - `operations`: `gridOperationSchema[]` (min 1, max 500)
    - `update`: `{ type: "update", pkValues: Record<string, CellValue>, changes: Record<string, CellValue>, expectedValues?: Record<string, CellValue> }`
    - `insert`: `{ type: "insert", values: Record<string, CellValue> }`
    - `delete`: `{ type: "delete", pkValues: Record<string, CellValue>, expectedValues?: Record<string, CellValue> }`
    - Note: `cellValueSchema` rejects non-finite numbers (`Number.isFinite`).
- **Response**: `{ ok: true, appliedCount: number, affectedRows: number, results: Array<{ index: number, type: string, affectedRows: number }> }`
- **Error Responses**: `{ ok: false, error: string }` (`400`, `403`, `404`, `409` stale row, `503`)
- **Frontend Consumers**:
  - `apps/web/components/results/data-grid.tsx` (`handleApplyChanges`)
  - `apps/web/components/database-explorer/dialogs/import-data-dialog.tsx` (`handleImport`)
