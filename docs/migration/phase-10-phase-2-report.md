# Phase 10 — Phase 2 Completion Report: Shared API Contracts Extraction

**Date**: 2026-12-25
**Branch**: `staging`
**Scope**: Extract all reusable API request/response Zod schemas and shared TypeScript types from `apps/web` into `packages/contracts` (`@datagrip/contracts`) and integrate them across `apps/web`.

---

## 1. Contract Inventory

All existing API endpoints, request/response schemas, validation rules, error codes, and frontend consumers were audited and documented in [phase-10-phase-2-contract-inventory.md](./phase-10-phase-2-contract-inventory.md) prior to extraction.

---

## 2. New Package Structure

```text
packages/contracts/
├── package.json
├── tsconfig.json
└── src/
    ├── index.ts
    ├── common/
    │   ├── errors.ts
    │   ├── pagination.ts
    │   ├── primitives.ts
    │   └── responses.ts
    ├── connection/
    │   ├── index.ts
    │   ├── schemas.ts
    │   └── types.ts
    ├── discovery/
    │   ├── index.ts
    │   ├── schemas.ts
    │   └── types.ts
    ├── query/
    │   ├── index.ts
    │   ├── schemas.ts
    │   └── types.ts
    ├── transaction/
    │   ├── index.ts
    │   ├── schemas.ts
    │   └── types.ts
    ├── objects/
    │   ├── index.ts
    │   ├── schemas.ts
    │   └── types.ts
    └── grid-edit/
        ├── index.ts
        ├── schemas.ts
        └── types.ts
```

---

## 3. Extracted Schemas & Types

- **Common**: `API_ERROR_HTTP_STATUS`, `apiErrorResponseSchema`, `ApiErrorResponse`, `apiOkBaseSchema`, `ApiOkBase`, `ApiSuccessResponse`, `ApiResponse`, `paginationRequestSchema`, `PaginationRequest`, `paginationMetadataSchema`, `PaginationMetadata`, `databaseEngineSchema`, `DatabaseEngine`, `sslModeSchema`, `SslMode`, `cellValueSchema`, `CellValue`, `RowRecord`, `ConnectionStatus`, `TransactionMode`, `IntrospectionLevel`.
- **Connection**: `connectionConfigSchema`, `ConnectionConfigInput`, `connectionActionSchema`, `ConnectionActionRequest`, `initialDatabaseInfoSchema`, `connectionTestResponseSchema`, `ConnectionTestResponse`, `connectionConnectResponseSchema`, `ConnectionConnectResponse`, `ServerConnectionConfig`, `DatabaseConnection`, `DatabaseMetadata`, `SchemaMetadata`, `TableMetadata`, `ColumnMetadata`, `IndexMetadata`, `ForeignKeyMetadata`, `ConstraintMetadata`, `ViewMetadata`, `RoutineMetadata`, `SequenceMetadata`, `TypeMetadata`, `ExtensionMetadata`, `SelectedTreeNode`.
- **Discovery**: `databaseObjectTypeSchema`, `databaseObjectRefSchema`, `DatabaseObjectRef`, `discoverActionSchema`, `discoverRequestSchema`, `DiscoverRequest`, `DatabaseInfo`, `SchemaInfo`, `TableInfo`, `SchemaObjectsInfo`, `TableDetails`, `ObjectProperties`, `DiscoverDatabasesResponse`, `DiscoverSchemasResponse`, `DiscoverSchemaObjectsResponse`, `DiscoverColumnsResponse`, `DiscoverPropertiesResponse`, `DiscoverDdlResponse`.
- **Query**: `queryRequestSchema`, `QueryRequest`, `cancelQueryRequestSchema`, `CancelQueryRequest`, `queryCancelResponseSchema`, `QueryCancelResponse`, `QueryResultColumn`, `BackendQueryResult`, `QueryResult`, `ExplainPlanNode`, `OutputLogEntry`, `MessageEntry`, `QueryHistoryItem`, `EditorTab`, `QueryExecuteResponse`.
- **Transaction**: `transactionRequestSchema`, `TransactionRequest`, `transactionBeginResponseSchema`, `TransactionBeginResponse`, `transactionStatusResponseSchema`, `TransactionStatusResponse`, `TransactionCommitResponse`, `TransactionRollbackResponse`.
- **Objects**: `createTableColumnInputSchema`, `createObjectInputSchema`, `renameObjectInputSchema`, `dropObjectInputSchema`, `objectsRequestSchema`, `ObjectsRequest`, `CreateObjectInput`, `RenameObjectInput`, `DropObjectInput`.
- **Grid Edit**: `GRID_EDIT_MAX_OPERATIONS` (`500`), `gridOperationSchema`, `GridOperation`, `gridEditRequestSchema`, `GridEditRequest`, `gridEditOperationResultSchema`, `GridEditOperationResult`, `gridEditResponseSchema`, `GridEditResponse`, `GridEditConflictError`.

---

## 4. Duplicate Definitions Removed

- Removed `connectionConfigSchema`, `connectionActionSchema`, `discoverRequestSchema`, `queryRequestSchema`, and `objectsRequestSchema` from `apps/web/lib/database/api-security.ts`.
- Removed inline `cancelSchema` from `apps/web/app/api/db/query/cancel/route.ts`.
- Removed inline `txSchema` from `apps/web/app/api/db/transaction/route.ts`.
- Removed inline `cellValueSchema`, `gridOperationSchema`, and `gridEditRequestSchema` from `apps/web/app/api/db/grid-edit/route.ts`.
- Removed duplicate domain/DTO interfaces from `apps/web/lib/database/adapters/database-adapter.ts` (now imported from `@datagrip/contracts` and re-exported for adapter compatibility).
- Removed `apps/web/types/database.ts`.

---

## 5. Existing Application Consumers Updated

- **API Routes**: `apps/web/app/api/db/connections/route.ts`, `discover/route.ts`, `objects/route.ts`, `query/route.ts`, `query/cancel/route.ts`, `transaction/route.ts`, `grid-edit/route.ts`.
- **Database Layer**: `apps/web/lib/database/api-security.ts`, `execution-manager.ts`, `query-pagination.ts`, `explain-parser.ts`, `adapters/database-adapter.ts`, `adapters/row-mapping.ts`, `adapters/postgres-adapter.ts`, `adapters/mysql-adapter.ts`.
- **Stores & Constants**: `apps/web/stores/connection-store.ts`, `editor-store.ts`, `explorer-store.ts`, `workspace-store.ts`, `constants/mock-database.ts`, `lib/export.ts`, `lib/sql-formatter.ts`.
- **UI Components**: `apps/web/components/connections/connection-dialog.tsx`, `database-explorer/explorer.tsx`, `database-selector-popover.tsx`, `context-menu/database-context-menu.tsx`, `dialogs/explorer-dialogs.tsx`, `dialogs/import-data-dialog.tsx`, `results/data-grid.tsx`, `results/explain-plan-view.tsx`, `shared/db-icon.tsx`.
- **Tests**: `apps/web/tests/database-ide.test.ts`, plus new `apps/web/tests/contracts.test.ts`.

---

## 6. Verification & Test Results

| Command | Status | Notes |
| --- | --- | --- |
| `bun install --frozen-lockfile` | **PASS** | 433 installs checked across 542 packages (no changes) |
| `bun run lint` (`biome check .`) | **PASS** | 119 files checked, 0 errors |
| `bun run typecheck` | **PASS** | `@datagrip/contracts` (49ms), `@datagrip/api` (45ms), `@datagrip/web` (629ms) |
| `bun run test:unit` | **PASS** | **37/37 tests** (`tests/database-ide.test.ts`: 27, `tests/contracts.test.ts`: 10) |
| `bun run build:web` | **PASS** | Next.js 16.5.1 Turbopack build succeeded in 4.08s |
| `bun run test:integration` | **BLOCKED** | Docker daemon not running locally (`unix:///var/run/docker.sock` unavailable); covered by CI |

---

## 7. Remaining Technical Limitations

- Docker-backed database integration tests (`bun run test:integration`) could not be executed locally because the Docker daemon is not running in this environment. CI will run them against PostgreSQL 18, MySQL 8.4, and MariaDB 11.

---

## 8. Confirmation

No Next.js API routes were migrated to Hono, no database adapters or drivers (`pg`, `mysql2`) were moved, and no authentication, session, CSRF, SSRF, or UI behavior was modified in Phase 2.

---

## 9. Phase 2 Final Review Corrections

### Response Schemas Added

- **Connection**: Added `connectionDisconnectResponseSchema` and `connectionDeleteResponseSchema` (reusing `apiOkBaseSchema`) alongside `connectionTestResponseSchema` and `connectionConnectResponseSchema`.
- **Discovery**: Added `databaseInfoSchema`, `schemaInfoSchema`, `tableInfoSchema`, `columnMetadataSchema`, `indexMetadataSchema`, `foreignKeyMetadataSchema`, `constraintMetadataSchema`, `viewMetadataSchema`, `routineMetadataSchema`, `sequenceMetadataSchema`, `typeMetadataSchema`, `schemaObjectsInfoSchema`, `tableDetailsSchema`, `objectPropertiesSchema`, and all 6 response schemas (`discoverDatabasesResponseSchema`, `discoverSchemasResponseSchema`, `discoverSchemaObjectsResponseSchema`, `discoverColumnsResponseSchema`, `discoverPropertiesResponseSchema`, `discoverDdlResponseSchema`), deriving `discovery/types.ts` via `z.infer`.
- **Query**: Added `queryResultColumnSchema`, `rowRecordSchema`, `backendQueryResultSchema` (preserving `BackendQueryResult` and merging `paginationMetadataSchema`), `queryResultSchema`, and `queryExecuteResponseSchema`, deriving `query/types.ts` via `z.infer`.
- **Transaction**: Added explicit `transactionCommitResponseSchema` (`status: "committed"`) and `transactionRollbackResponseSchema` (`status: "rolled_back"`) alongside `transactionBeginResponseSchema`, deriving `transaction/types.ts` via `z.infer`.
- **Objects**: Added `objectsResponseSchema` (reusing `apiOkBaseSchema`).

### `CreateObjectInput` Alignment

- Verified `PostgresAdapter.createObject` and `MysqlAdapter.createObject` only execute `CREATE DATABASE <name>` and do not read `owner`.
- Removed the unused `owner?: string` property from `CreateObjectInput` and derived `CreateObjectInput`, `RenameObjectInput`, and `DropObjectInput` directly via `z.infer` in `packages/contracts/src/objects/types.ts`.

### Post-Correction Verification

| Command | Status | Notes |
| --- | --- | --- |
| `bun install --frozen-lockfile` | **PASS** | 433 installs checked across 542 packages |
| `bun run lint` (`biome check .`) | **PASS** | 119 files checked, 0 errors |
| `bun run typecheck` | **PASS** | `@datagrip/contracts` (49ms), `@datagrip/api` (43ms), `@datagrip/web` (625ms) |
| `bun run test:unit` | **PASS** | **41/41 tests** (`tests/database-ide.test.ts`: 27, `tests/contracts.test.ts`: 14) |
| `bun run build:web` | **PASS** | Next.js 16.5.1 Turbopack build succeeded |
| `bun run test:integration` | **BLOCKED** | Docker daemon not running locally (`unix:///var/run/docker.sock` unavailable); covered by CI |

