import { z } from "zod";
import { paginationRequestSchema } from "../common/pagination";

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
