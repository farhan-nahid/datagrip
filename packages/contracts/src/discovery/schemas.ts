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
