import { z } from "zod";

export const transactionRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("begin"),
    connectionId: z.string().min(1).max(128),
    database: z.string().min(1).max(128),
    schema: z.string().max(128).optional(),
  }),
  z.object({
    action: z.literal("commit"),
    transactionId: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("rollback"),
    transactionId: z.string().min(1).max(128),
  }),
]);

export type TransactionRequest = z.infer<typeof transactionRequestSchema>;

export const transactionBeginResponseSchema = z.object({
  ok: z.literal(true),
  transactionId: z.string(),
  status: z.literal("active"),
});

export type TransactionBeginResponse = z.infer<typeof transactionBeginResponseSchema>;

export const transactionCommitResponseSchema = z.object({
  ok: z.literal(true),
  status: z.literal("committed"),
});

export type TransactionCommitResponse = z.infer<typeof transactionCommitResponseSchema>;

export const transactionRollbackResponseSchema = z.object({
  ok: z.literal(true),
  status: z.literal("rolled_back"),
});

export type TransactionRollbackResponse = z.infer<
  typeof transactionRollbackResponseSchema
>;

export const transactionStatusResponseSchema = z.object({
  ok: z.literal(true),
  status: z.enum(["committed", "rolled_back"]),
});

export type TransactionStatusResponse = z.infer<typeof transactionStatusResponseSchema>;
