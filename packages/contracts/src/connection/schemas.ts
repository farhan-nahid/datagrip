import { z } from "zod";
import { databaseEngineSchema, sslModeSchema } from "../common/primitives";
import { apiOkBaseSchema } from "../common/responses";

export const connectionConfigSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  engine: databaseEngineSchema,
  host: z.string().min(1).max(255),
  port: z.number().int().min(0).max(65535),
  database: z.string().min(1).max(128),
  username: z.string().min(1).max(128),
  password: z.string().max(512).optional(),
  sslMode: sslModeSchema,
  connectionUrl: z.string().max(1024).optional(),
});

export type ConnectionConfigInput = z.infer<typeof connectionConfigSchema>;

export const connectionActionSchema = z.object({
  action: z.enum(["test", "connect", "disconnect"]),
  config: connectionConfigSchema,
});

export type ConnectionActionRequest = z.infer<typeof connectionActionSchema>;

export const initialDatabaseInfoSchema = z.object({
  name: z.string(),
  owner: z.string(),
  encoding: z.string(),
  allowConnect: z.boolean(),
  isTemplate: z.boolean(),
});

export const connectionTestResponseSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
  latencyMs: z.number(),
});

export type ConnectionTestResponse = z.infer<typeof connectionTestResponseSchema>;

export const connectionConnectResponseSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
  latencyMs: z.number(),
  initialDatabase: initialDatabaseInfoSchema,
});

export type ConnectionConnectResponse = z.infer<typeof connectionConnectResponseSchema>;

export const connectionDisconnectResponseSchema = apiOkBaseSchema;
export type ConnectionDisconnectResponse = z.infer<
  typeof connectionDisconnectResponseSchema
>;

export const connectionDeleteResponseSchema = apiOkBaseSchema;
export type ConnectionDeleteResponse = z.infer<typeof connectionDeleteResponseSchema>;
