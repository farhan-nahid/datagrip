import type {
  ConnectionStatus,
  DatabaseEngine,
  IntrospectionLevel,
  SslMode,
} from "../common/primitives";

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
