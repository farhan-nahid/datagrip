import { z } from "zod";
import { cellValueSchema } from "../common/primitives";

export const GRID_EDIT_MAX_OPERATIONS = 500;

export const gridOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("update"),
    pkValues: z.record(z.string(), cellValueSchema),
    changes: z.record(z.string(), cellValueSchema),
    expectedValues: z.record(z.string(), cellValueSchema).optional(),
  }),
  z.object({
    type: z.literal("insert"),
    values: z.record(z.string(), cellValueSchema),
  }),
  z.object({
    type: z.literal("delete"),
    pkValues: z.record(z.string(), cellValueSchema),
    expectedValues: z.record(z.string(), cellValueSchema).optional(),
  }),
]);

export type GridOperation = z.infer<typeof gridOperationSchema>;

export const gridEditRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  database: z.string().min(1).max(128),
  schema: z.string().min(1).max(128),
  table: z.string().min(1).max(128),
  operations: z.array(gridOperationSchema).min(1).max(GRID_EDIT_MAX_OPERATIONS),
});

export type GridEditRequest = z.infer<typeof gridEditRequestSchema>;

export const gridEditOperationResultSchema = z.object({
  index: z.number().int().min(0),
  type: z.string(),
  affectedRows: z.number().int().min(0),
});

export type GridEditOperationResult = z.infer<typeof gridEditOperationResultSchema>;

export const gridEditResponseSchema = z.object({
  ok: z.literal(true),
  appliedCount: z.number().int().min(0),
  affectedRows: z.number().int().min(0),
  results: z.array(gridEditOperationResultSchema),
});

export type GridEditResponse = z.infer<typeof gridEditResponseSchema>;
