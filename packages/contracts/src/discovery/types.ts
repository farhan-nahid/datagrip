import type {
  ColumnMetadata,
  ConstraintMetadata,
  ForeignKeyMetadata,
  IndexMetadata,
  RoutineMetadata,
  SequenceMetadata,
  TypeMetadata,
  ViewMetadata,
} from "../connection/types";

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

export interface TableDetails {
  columns: ColumnMetadata[];
  indexes: IndexMetadata[];
  foreignKeys: ForeignKeyMetadata[];
  constraints: ConstraintMetadata[];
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

export interface DiscoverDatabasesResponse {
  ok: true;
  databases: DatabaseInfo[];
}

export interface DiscoverSchemasResponse {
  ok: true;
  schemas: SchemaInfo[];
}

export interface DiscoverSchemaObjectsResponse {
  ok: true;
  objects: SchemaObjectsInfo;
}

export interface DiscoverColumnsResponse {
  ok: true;
  details: TableDetails;
}

export interface DiscoverPropertiesResponse {
  ok: true;
  properties: ObjectProperties;
}

export interface DiscoverDdlResponse {
  ok: true;
  ddl: string;
}
