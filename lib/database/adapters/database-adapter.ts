import type {
  ColumnMetadata,
  ConstraintMetadata,
  DatabaseEngine,
  ForeignKeyMetadata,
  IndexMetadata,
  QueryResultColumn,
  RoutineMetadata,
  RowRecord,
  SequenceMetadata,
  SslMode,
  TypeMetadata,
  ViewMetadata,
} from "@/types/database";

export interface ServerConnectionConfig {
  id: string;
  name: string;
  engine: DatabaseEngine;
  host: string;
  port: number;
  database: string; // initial / maintenance database
  username: string;
  password?: string;
  sslMode: SslMode;
  connectionUrl?: string;
  /** Validated, pinned address chosen by resolveAndValidateHost(). */
  resolvedAddress?: string;
  resolvedFamily?: 4 | 6;
}

export interface DatabaseInfo {
  name: string;
  owner: string;
  encoding: string;
  allowConnect: boolean;
  isTemplate: boolean;
  sizeBytes?: number;
}

export interface SchemaInfo {
  name: string;
  owner?: string;
  isSystem?: boolean;
}

export interface TableInfo {
  name: string;
  rowCount: number;
  sizeBytes: number;
}

export interface SchemaObjectsInfo {
  tables: TableInfo[];
  views: ViewMetadata[];
  functions: RoutineMetadata[];
  procedures: RoutineMetadata[];
  sequences: SequenceMetadata[];
  types: TypeMetadata[];
}

export interface DatabaseObjectRef {
  type:
    | "datasource"
    | "database"
    | "schema"
    | "table"
    | "view"
    | "function"
    | "procedure"
    | "sequence"
    | "type"
    | "column";
  database?: string;
  schema?: string;
  table?: string;
  name: string;
}

export type CreateObjectInput =
  | { kind: "database"; name: string; owner?: string }
  | { kind: "schema"; database: string; name: string }
  | {
      kind: "table";
      database: string;
      schema: string;
      name: string;
      columns?: { name: string; type: string; nullable: boolean; primaryKey?: boolean }[];
    };

export interface RenameObjectInput {
  kind: "database" | "schema" | "table" | "column";
  database: string;
  schema?: string;
  table?: string;
  oldName: string;
  newName: string;
}

export interface DropObjectInput {
  kind: "database" | "schema" | "table" | "view" | "column";
  database: string;
  schema?: string;
  table?: string;
  name: string;
  cascade?: boolean;
}

export interface ObjectProperties {
  name: string;
  type: string;
  owner?: string;
  encoding?: string;
  sizeBytes?: number;
  rowCount?: number;
  extra: Record<string, string | number | boolean>;
}

export interface BackendQueryResult {
  columns: QueryResultColumn[];
  rows: RowRecord[];
  rowCount: number;
  affectedRows?: number;
  executionTimeMs: number;
  statusMessage?: string;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
  truncated?: boolean;
  paginated?: boolean;
}

export interface DatabaseAdapter {
  testConnection(): Promise<{ ok: boolean; version: string; latencyMs: number }>;
  discoverDatabases(includeTemplates?: boolean): Promise<DatabaseInfo[]>;
  getSchemas(database: string): Promise<SchemaInfo[]>;
  getTables(database: string, schema: string): Promise<TableInfo[]>;
  getSchemaObjects(database: string, schema: string): Promise<SchemaObjectsInfo>;
  getColumns(database: string, schema: string, table: string): Promise<ColumnMetadata[]>;
  getTableDetails(
    database: string,
    schema: string,
    table: string,
  ): Promise<{
    columns: ColumnMetadata[];
    indexes: IndexMetadata[];
    foreignKeys: ForeignKeyMetadata[];
    constraints: ConstraintMetadata[];
  }>;
  executeQuery(
    database: string,
    sql: string,
    schema?: string,
  ): Promise<BackendQueryResult>;
  createObject(input: CreateObjectInput): Promise<void>;
  renameObject(input: RenameObjectInput): Promise<void>;
  dropObject(input: DropObjectInput): Promise<void>;
  truncateTable(database: string, schema: string, table: string): Promise<void>;
  getObjectProperties(object: DatabaseObjectRef): Promise<ObjectProperties>;
  generateDDL(object: DatabaseObjectRef): Promise<string>;
}

export function quotePgIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

export function quoteMysqlIdent(ident: string): string {
  return `\`${ident.replace(/`/g, "``")}\``;
}
