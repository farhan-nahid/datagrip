# Data Model

Primary domain types live in `types/database.ts`. Adapter/transport DTOs live in `lib/database/adapters/database-adapter.ts`. Keep these in sync when adding capabilities.

## Core Enums and Connection

- `DatabaseEngine`: `"postgresql" | "mysql" | "mariadb" | "sqlite" | "mssql" | "mongodb"`. Only PostgreSQL, MySQL, MariaDB have live adapters.
- `SslMode`: `"disable" | "require" | "verify-ca" | "verify-full"`.
- `ConnectionStatus`: `"connected" | "disconnected" | "connecting" | "error"`. Current UI mostly sets `connected`/`disconnected`.
- `TransactionMode`: `"auto" | "manual"`.
- `IntrospectionLevel`: `1 | 2 | 3 | 4 | "custom"`. Stored/displayed only; no runtime branching found in current source.
- `DatabaseConnection`: id, name, engine, host, port, database, username, optional password, sslMode, optional connectionUrl, color, status, optional version/readOnly/isLive/requiresPassword/includeTemplates, selectedDatabases, hiddenDatabases, optional introspectionLevel, databases.
- Password is optional in client type and stripped before localStorage persistence; live configs hold password in server session memory.

## Metadata Tree

- `DatabaseMetadata`: id, name, owner?, encoding?, allowConnect?, isTemplate?, sizeBytes?, isConnected?, schemasLoaded?, isLoading?, `schemas: SchemaMetadata[]`, extensions?.
- `SchemaMetadata`: id, name, owner?, isSystem?, objectsLoaded?, isLoading?, arrays: tables, views, functions, procedures, sequences, types.
- `TableMetadata`: id, name, rowCount, sizeBytes, columnsLoaded?, isLoading?, columns, indexes, foreignKeys, constraints, ddl.
- `ColumnMetadata`: name, dataType, nullable, defaultValue?, isPrimaryKey?, isForeignKey?, references? `{table, column}`, comment?.
- `IndexMetadata`: name, columns, isUnique, method `"btree" | "hash" | "gin" | "gist"`.
- `ForeignKeyMetadata`: name, columns, referencedTable, referencedColumns, onDelete (`CASCADE|RESTRICT|SET NULL|NO ACTION`), onUpdate (`CASCADE|RESTRICT|NO ACTION`).
- `ConstraintMetadata`: name, type (`PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK`), definition.
- `ViewMetadata`: id, name, columns, definition.
- `RoutineMetadata`: id, name, kind (`function|procedure`), returnType, parameters, language, definition.
- `SequenceMetadata`: id, name, currentValue, increment, minValue, maxValue.
- `TypeMetadata`: id, name, kind (`enum|composite|domain`), values?, definition.
- `ExtensionMetadata`: name, version, description.
- `SelectedTreeNode`: discriminated-ish shape with `type` (`connection|database|schema|table|view|function|procedure|sequence|type|column`), connectionId, optional database, schema, objectName, tableName, columnName.

## Results, Explain, Logs, Tabs

- `CellValue = string | number | boolean | null`; `RowRecord = Record<string, CellValue>`.
- `QueryResultColumn`: name, dataType, optional isPrimaryKey, isForeignKey. Postgres adapter returns PostgreSQL type OIDs as `dataType`; MySQL adapter returns `"mysql"`.
- `QueryResult`: id, query, columns, rows, rowCount, executionTimeMs, executedAt, connectionId, schema, tableName?, affectedRows?, statusMessage?.
- `ExplainPlanNode`: id, operation, relation?, costStartup, costTotal, rows, width, actualTimeMs?, actualRows?, loops?, filter?, indexName?, children.
- `OutputLogEntry`: id, timestamp, connectionName, sql, durationMs, status (`success|error|info`), summary.
- `MessageEntry`: id, timestamp, level (`info|warning|error`), source, message.
- `QueryHistoryItem`: id, sql, connectionId, connectionName, schema, executedAt, durationMs, rowCount, status (`success|error`), errorMessage?.
- `EditorTab`: id, title, type (`console|table|ddl`), connectionId, schema, database, content, isDirty, tableName?, cursorLine, cursorColumn, lastResult?, explainPlan?. Only `console`/`table` are currently created by `openNewConsole`/`openTableTab`; `ddl` exists in type only.

## Adapter DTOs (`database-adapter.ts`)

- `ServerConnectionConfig`: id, name, engine, host, port, database (initial/maintenance), username, optional password, sslMode, optional connectionUrl.
- `DatabaseInfo`: name, owner, encoding, allowConnect, isTemplate, sizeBytes?.
- `SchemaInfo`: name, owner?, isSystem?.
- `TableInfo`: name, rowCount, sizeBytes.
- `SchemaObjectsInfo`: tables, views, functions, procedures, sequences, types.
- `DatabaseObjectRef`: type (`datasource|database|schema|table|view|function|procedure|sequence|type|column`), database?, schema?, table?, name.
- `CreateObjectInput`: database `{name, owner?}`; schema `{database, name}`; table `{database, schema, name, columns?: {name,type,nullable,primaryKey?}[]}`.
- `RenameObjectInput`: kind (`database|schema|table|column`), database, schema?, table?, oldName, newName.
- `DropObjectInput`: kind (`database|schema|table|view|column`), database, schema?, table?, name, cascade?.
- `ObjectProperties`: name, type, owner?, encoding?, sizeBytes?, rowCount?, extra `Record<string, string|number|boolean>`.
- `BackendQueryResult`: columns, rows, rowCount, affectedRows?, executionTimeMs, statusMessage?.

## Persisted vs Runtime Data

- Persisted in `datagrip-connections`: safe connection fields (password stripped), `selectedDatabases`, and reconstructed database shells with no loaded schemas; status forced to `disconnected` and `requiresPassword` set when previously live.
- Persisted in `datagrip-editor`: tabs with `lastResult` and `explainPlan` stripped, activeTabId, transactionMode, history sliced to 100 items.
- Persisted in `datagrip-explorer`: expandedIds, selectedNode, searchQuery.
- Persisted in `datagrip-preferences`: all preference fields.
- Persisted in `datagrip-workspace`: panel visibility, active bottom tab, right tool window, panel percentage sizes. Dialog open states are not persisted.

## ID Conventions

- Connection: `conn-${Date.now()}` in stores unless editing existing id.
- Metadata ids: `${connId}:db:${name}`, then `:sch:`, `:tbl:` segments.
- Tabs: `tab-${Date.now()}`, `tab-tbl-${Date.now()}`.
- Explain node ids: `plan-${path}` (PostgreSQL) or `mysql-root`.
- Transaction ids: `tx-${crypto.randomUUID()}`.
- Execution ids: client `exec-${Date.now()}-${random}`; server fallback `exec-${Date.now()}`.
