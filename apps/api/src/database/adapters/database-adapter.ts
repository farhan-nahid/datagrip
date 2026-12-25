import type {
  BackendQueryResult,
  ColumnMetadata,
  ConstraintMetadata,
  CreateObjectInput,
  DatabaseInfo,
  DatabaseObjectRef,
  DropObjectInput,
  ForeignKeyMetadata,
  IndexMetadata,
  ObjectProperties,
  RenameObjectInput,
  SchemaInfo,
  SchemaObjectsInfo,
  ServerConnectionConfig,
  TableInfo,
} from "@datagrip/contracts";

export type {
  BackendQueryResult,
  CreateObjectInput,
  DatabaseInfo,
  DatabaseObjectRef,
  DropObjectInput,
  ObjectProperties,
  RenameObjectInput,
  SchemaInfo,
  SchemaObjectsInfo,
  ServerConnectionConfig,
  TableInfo,
};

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
