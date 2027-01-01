import type { z } from "zod";
import type {
  databaseInfoSchema,
  discoverColumnsResponseSchema,
  discoverDatabasesResponseSchema,
  discoverDdlResponseSchema,
  discoverPropertiesResponseSchema,
  discoverSchemaObjectsResponseSchema,
  discoverSchemasResponseSchema,
  objectPropertiesSchema,
  schemaInfoSchema,
  schemaObjectsInfoSchema,
  tableDetailsSchema,
  tableInfoSchema,
} from "./schemas";

export type DatabaseInfo = z.infer<typeof databaseInfoSchema>;
export type SchemaInfo = z.infer<typeof schemaInfoSchema>;
export type TableInfo = z.infer<typeof tableInfoSchema>;
export type SchemaObjectsInfo = z.infer<typeof schemaObjectsInfoSchema>;
export type TableDetails = z.infer<typeof tableDetailsSchema>;
export type ObjectProperties = z.infer<typeof objectPropertiesSchema>;

export type DiscoverDatabasesResponse = z.infer<typeof discoverDatabasesResponseSchema>;
export type DiscoverSchemasResponse = z.infer<typeof discoverSchemasResponseSchema>;
export type DiscoverSchemaObjectsResponse = z.infer<
  typeof discoverSchemaObjectsResponseSchema
>;
export type DiscoverColumnsResponse = z.infer<typeof discoverColumnsResponseSchema>;
export type DiscoverPropertiesResponse = z.infer<typeof discoverPropertiesResponseSchema>;
export type DiscoverDdlResponse = z.infer<typeof discoverDdlResponseSchema>;
