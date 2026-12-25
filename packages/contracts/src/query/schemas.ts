import { z } from "zod";
import { paginationMetadataSchema, paginationRequestSchema } from "../common/pagination";
import { cellValueSchema } from "../common/primitives";

export const queryRequestSchema = z
  .object({
    connectionId: z.string().min(1).max(128),
    database: z.string().min(1).max(128),
    schema: z.string().max(128).optional(),
    sql: z.string().min(1).max(500_000),
    executionId: z.string().max(128).optional(),
    transactionId: z.string().max(128).optional(),
    timeoutMs: z.number().int().min(500).max(300_000).optional(),
  })
  .merge(paginationRequestSchema);

export type QueryRequest = z.infer<typeof queryRequestSchema>;

export const cancelQueryRequestSchema = z.object({
  executionId: z.string().min(1).max(128),
});

export type CancelQueryRequest = z.infer<typeof cancelQueryRequestSchema>;

export const queryCancelResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
});

export type QueryCancelResponse = z.infer<typeof queryCancelResponseSchema>;

export const queryResultColumnSchema = z.object({
  name: z.string(),
  dataType: z.string(),
  isPrimaryKey: z.boolean().optional(),
  isForeignKey: z.boolean().optional(),
});

export const rowRecordSchema = z.record(z.string(), cellValueSchema);

export const backendQueryResultSchema = z
  .object({
    columns: z.array(queryResultColumnSchema),
    rows: z.array(rowRecordSchema),
    rowCount: z.number().int().min(0),
    affectedRows: z.number().int().min(0).optional(),
    executionTimeMs: z.number().min(0),
    statusMessage: z.string().optional(),
  })
  .merge(paginationMetadataSchema);

export const queryResultSchema = backendQueryResultSchema.extend({
  id: z.string(),
  query: z.string(),
  executedAt: z.string(),
  connectionId: z.string(),
  schema: z.string(),
  tableName: z.string().optional(),
});

export const queryExecuteResponseSchema = z.object({
  ok: z.literal(true),
  result: backendQueryResultSchema,
});
