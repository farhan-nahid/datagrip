export type DatabaseEngine =
  "postgresql" | "mysql" | "mariadb" | "sqlite" | "mssql" | "mongodb";

export type SslMode = "disable" | "require" | "verify-ca" | "verify-full";

export type ConnectionStatus = "connected" | "disconnected" | "connecting" | "error";

export type TransactionMode = "auto" | "manual";

export type IntrospectionLevel = 1 | 2 | 3 | 4 | "custom";

export interface DatabaseConnection {
  id: string;
  name: string;
  engine: DatabaseEngine;
  host: string;
  port: number;
  database: string;
  username: string;
  password?: string;
  sslMode: SslMode;
  connectionUrl?: string;
  color: string;
  status: ConnectionStatus;
  version?: string;
  readOnly?: boolean;
  isLive?: boolean;
  requiresPassword?: boolean;
  includeTemplates?: boolean;
  selectedDatabases?: string[];
  totalDatabasesCount?: number;
  hiddenDatabases?: string[];
  introspectionLevel?: IntrospectionLevel;
  databases: DatabaseMetadata[];
}

export interface DatabaseMetadata {
  id: string;
  name: string;
  owner?: string;
  encoding?: string;
  allowConnect?: boolean;
  isTemplate?: boolean;
  sizeBytes?: number;
  isConnected?: boolean;
  schemasLoaded?: boolean;
  isLoading?: boolean;
  schemas: SchemaMetadata[];
  extensions?: ExtensionMetadata[];
}

export interface SchemaMetadata {
  id: string;
  name: string;
  owner?: string;
  isSystem?: boolean;
  objectsLoaded?: boolean;
  isLoading?: boolean;
  tables: TableMetadata[];
  views: ViewMetadata[];
  functions: RoutineMetadata[];
  procedures: RoutineMetadata[];
  sequences: SequenceMetadata[];
  types: TypeMetadata[];
}

export interface ColumnMetadata {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue?: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  references?: {
    table: string;
    column: string;
  };
  comment?: string;
}

export interface IndexMetadata {
  name: string;
  columns: string[];
  isUnique: boolean;
  method: "btree" | "hash" | "gin" | "gist";
}

export interface ForeignKeyMetadata {
  name: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
  onDelete: "CASCADE" | "RESTRICT" | "SET NULL" | "NO ACTION";
  onUpdate: "CASCADE" | "RESTRICT" | "NO ACTION";
}

export interface ConstraintMetadata {
  name: string;
  type: "PRIMARY KEY" | "FOREIGN KEY" | "UNIQUE" | "CHECK";
  definition: string;
}

export interface TableMetadata {
  id: string;
  name: string;
  rowCount: number;
  sizeBytes: number;
  columnsLoaded?: boolean;
  isLoading?: boolean;
  columns: ColumnMetadata[];
  indexes: IndexMetadata[];
  foreignKeys: ForeignKeyMetadata[];
  constraints: ConstraintMetadata[];
  ddl: string;
}

export interface ViewMetadata {
  id: string;
  name: string;
  columns: ColumnMetadata[];
  definition: string;
}

export interface RoutineMetadata {
  id: string;
  name: string;
  kind: "function" | "procedure";
  returnType: string;
  parameters: string;
  language: string;
  definition: string;
}

export interface SequenceMetadata {
  id: string;
  name: string;
  currentValue: number;
  increment: number;
  minValue: number;
  maxValue: number;
}

export interface TypeMetadata {
  id: string;
  name: string;
  kind: "enum" | "composite" | "domain";
  values?: string[];
  definition: string;
}

export interface ExtensionMetadata {
  name: string;
  version: string;
  description: string;
}

export type CellValue = string | number | boolean | null;

export type RowRecord = Record<string, CellValue>;

export interface QueryResultColumn {
  name: string;
  dataType: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
}

export interface QueryResult {
  id: string;
  query: string;
  columns: QueryResultColumn[];
  rows: RowRecord[];
  rowCount: number;
  executionTimeMs: number;
  executedAt: string;
  connectionId: string;
  schema: string;
  tableName?: string;
  affectedRows?: number;
  statusMessage?: string;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
  truncated?: boolean;
  paginated?: boolean;
}

export interface ExplainPlanNode {
  id: string;
  operation: string;
  relation?: string;
  costStartup: number;
  costTotal: number;
  rows: number;
  width: number;
  actualTimeMs?: number;
  actualRows?: number;
  loops?: number;
  filter?: string;
  indexName?: string;
  children: ExplainPlanNode[];
}

export interface OutputLogEntry {
  id: string;
  timestamp: string;
  connectionName: string;
  sql: string;
  durationMs: number;
  status: "success" | "error" | "info";
  summary: string;
}

export interface MessageEntry {
  id: string;
  timestamp: string;
  level: "info" | "warning" | "error";
  source: string;
  message: string;
}

export interface QueryHistoryItem {
  id: string;
  sql: string;
  connectionId: string;
  connectionName: string;
  schema: string;
  executedAt: string;
  durationMs: number;
  rowCount: number;
  status: "success" | "error";
  errorMessage?: string;
}

export interface EditorTab {
  id: string;
  title: string;
  type: "console" | "table" | "ddl";
  connectionId: string;
  schema: string;
  database: string;
  content: string;
  isDirty: boolean;
  tableName?: string;
  cursorLine: number;
  cursorColumn: number;
  lastResult?: QueryResult;
  explainPlan?: ExplainPlanNode;
}

export interface SelectedTreeNode {
  type:
    | "connection"
    | "database"
    | "schema"
    | "table"
    | "view"
    | "function"
    | "procedure"
    | "sequence"
    | "type"
    | "column";
  connectionId: string;
  database?: string;
  schema?: string;
  objectName?: string;
  tableName?: string;
  columnName?: string;
}
