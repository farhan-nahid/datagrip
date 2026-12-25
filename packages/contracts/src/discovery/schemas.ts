import { z } from "zod";

export const databaseObjectTypeSchema = z.enum([
  "datasource",
  "database",
  "schema",
  "table",
  "view",
  "function",
  "procedure",
  "sequence",
  "type",
  "column",
]);

export const databaseObjectRefSchema = z.object({
  type: databaseObjectTypeSchema,
  database: z.string().max(128).optional(),
  schema: z.string().max(128).optional(),
  table: z.string().max(128).optional(),
  name: z.string().min(1).max(128),
});

export type DatabaseObjectRef = z.infer<typeof databaseObjectRefSchema>;

export const discoverActionSchema = z.enum([
  "databases",
  "schemas",
  "schemaObjects",
  "columns",
  "properties",
  "ddl",
]);

export const discoverRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  action: discoverActionSchema,
  database: z.string().max(128).optional(),
  schema: z.string().max(128).optional(),
  table: z.string().max(128).optional(),
  includeTemplates: z.boolean().optional(),
  object: databaseObjectRefSchema.optional(),
});

export type DiscoverRequest = z.infer<typeof discoverRequestSchema>;

export const databaseInfoSchema = z.object({
  name: z.string(),
  owner: z.string(),
  encoding: z.string(),
  allowConnect: z.boolean(),
  isTemplate: z.boolean(),
  sizeBytes: z.number().optional(),
});

export const schemaInfoSchema = z.object({
  name: z.string(),
  owner: z.string().optional(),
  isSystem: z.boolean().optional(),
});

export const tableInfoSchema = z.object({
  name: z.string(),
  rowCount: z.number(),
  sizeBytes: z.number(),
});

export const columnMetadataSchema = z.object({
  name: z.string(),
  dataType: z.string(),
  nullable: z.boolean(),
  defaultValue: z.string().optional(),
  isPrimaryKey: z.boolean().optional(),
  isForeignKey: z.boolean().optional(),
  references: z
    .object({
      table: z.string(),
      column: z.string(),
    })
    .optional(),
  comment: z.string().optional(),
});

export const indexMetadataSchema = z.object({
  name: z.string(),
  columns: z.array(z.string()),
  isUnique: z.boolean(),
  method: z.enum(["btree", "hash", "gin", "gist"]),
});

export const foreignKeyMetadataSchema = z.object({
  name: z.string(),
  columns: z.array(z.string()),
  referencedTable: z.string(),
  referencedColumns: z.array(z.string()),
  onDelete: z.enum(["CASCADE", "RESTRICT", "SET NULL", "NO ACTION"]),
  onUpdate: z.enum(["CASCADE", "RESTRICT", "NO ACTION"]),
});

export const constraintMetadataSchema = z.object({
  name: z.string(),
  type: z.enum(["PRIMARY KEY", "FOREIGN KEY", "UNIQUE", "CHECK"]),
  definition: z.string(),
});

export const viewMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  columns: z.array(columnMetadataSchema),
  definition: z.string(),
});

export const routineMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["function", "procedure"]),
  returnType: z.string(),
  parameters: z.string(),
  language: z.string(),
  definition: z.string(),
});

export const sequenceMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  currentValue: z.number(),
  increment: z.number(),
  minValue: z.number(),
  maxValue: z.number(),
});

export const typeMetadataSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["enum", "composite", "domain"]),
  values: z.array(z.string()).optional(),
  definition: z.string(),
});

export const schemaObjectsInfoSchema = z.object({
  tables: z.array(tableInfoSchema),
  views: z.array(viewMetadataSchema),
  functions: z.array(routineMetadataSchema),
  procedures: z.array(routineMetadataSchema),
  sequences: z.array(sequenceMetadataSchema),
  types: z.array(typeMetadataSchema),
});

export const tableDetailsSchema = z.object({
  columns: z.array(columnMetadataSchema),
  indexes: z.array(indexMetadataSchema),
  foreignKeys: z.array(foreignKeyMetadataSchema),
  constraints: z.array(constraintMetadataSchema),
});

export const objectPropertiesSchema = z.object({
  name: z.string(),
  type: z.string(),
  owner: z.string().optional(),
  encoding: z.string().optional(),
  sizeBytes: z.number().optional(),
  rowCount: z.number().optional(),
  extra: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

export const discoverDatabasesResponseSchema = z.object({
  ok: z.literal(true),
  databases: z.array(databaseInfoSchema),
});

export const discoverSchemasResponseSchema = z.object({
  ok: z.literal(true),
  schemas: z.array(schemaInfoSchema),
});

export const discoverSchemaObjectsResponseSchema = z.object({
  ok: z.literal(true),
  objects: schemaObjectsInfoSchema,
});

export const discoverColumnsResponseSchema = z.object({
  ok: z.literal(true),
  details: tableDetailsSchema,
});

export const discoverPropertiesResponseSchema = z.object({
  ok: z.literal(true),
  properties: objectPropertiesSchema,
});

export const discoverDdlResponseSchema = z.object({
  ok: z.literal(true),
  ddl: z.string(),
});
