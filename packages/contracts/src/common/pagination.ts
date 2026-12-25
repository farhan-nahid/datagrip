import { z } from "zod";

export const paginationRequestSchema = z.object({
  limit: z.number().int().min(1).max(100_000).optional(),
  offset: z.number().int().min(0).max(1_000_000_000).optional(),
});

export type PaginationRequest = z.infer<typeof paginationRequestSchema>;

export const paginationMetadataSchema = z.object({
  limit: z.number().int().min(1).optional(),
  offset: z.number().int().min(0).optional(),
  hasMore: z.boolean().optional(),
  truncated: z.boolean().optional(),
  paginated: z.boolean().optional(),
});

export type PaginationMetadata = z.infer<typeof paginationMetadataSchema>;
