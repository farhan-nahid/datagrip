import { z } from "zod";
import type { ApiErrorResponse } from "./errors";

export const apiOkBaseSchema = z.object({
  ok: z.literal(true),
});

export type ApiOkBase = z.infer<typeof apiOkBaseSchema>;

export type ApiSuccessResponse<
  T extends Record<string, unknown> = Record<string, never>,
> = { ok: true } & T;

export type ApiResponse<T extends Record<string, unknown> = Record<string, never>> =
  ApiSuccessResponse<T> | ApiErrorResponse;
