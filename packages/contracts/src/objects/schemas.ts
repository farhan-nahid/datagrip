import { z } from "zod";
import { apiOkBaseSchema } from "../common/responses";

export const createTableColumnInputSchema = z.object({
  name: z.string().min(1).max(128),
  type: z.string().min(1).max(128),
  nullable: z.boolean(),
  primaryKey: z.boolean().optional(),
});

export const createObjectInputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("database"), name: z.string().min(1).max(128) }),
  z.object({
    kind: z.literal("schema"),
    database: z.string().min(1).max(128),
    name: z.string().min(1).max(128),
  }),
  z.object({
    kind: z.literal("table"),
    database: z.string().min(1).max(128),
    schema: z.string().min(1).max(128),
    name: z.string().min(1).max(128),
    columns: z.array(createTableColumnInputSchema).optional(),
  }),
]);

export const renameObjectInputSchema = z.object({
  kind: z.enum(["database", "schema", "table", "column"]),
  database: z.string().min(1).max(128),
  schema: z.string().max(128).optional(),
  table: z.string().max(128).optional(),
  oldName: z.string().min(1).max(128),
  newName: z.string().min(1).max(128),
});

export const dropObjectInputSchema = z.object({
  kind: z.enum(["database", "schema", "table", "view", "column"]),
  database: z.string().min(1).max(128),
  schema: z.string().max(128).optional(),
  table: z.string().max(128).optional(),
  name: z.string().min(1).max(128),
  cascade: z.boolean().optional(),
});

export const objectsRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("create"),
    input: createObjectInputSchema,
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("rename"),
    input: renameObjectInputSchema,
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("drop"),
    input: dropObjectInputSchema,
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("truncate"),
    database: z.string().min(1).max(128),
    schema: z.string().min(1).max(128),
    table: z.string().min(1).max(128),
  }),
]);

export type ObjectsRequest = z.infer<typeof objectsRequestSchema>;

export const objectsResponseSchema = apiOkBaseSchema;
export type ObjectsResponse = z.infer<typeof objectsResponseSchema>;
