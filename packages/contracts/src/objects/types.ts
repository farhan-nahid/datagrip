import type { z } from "zod";
import type {
  createObjectInputSchema,
  dropObjectInputSchema,
  renameObjectInputSchema,
} from "./schemas";

export type CreateObjectInput = z.infer<typeof createObjectInputSchema>;
export type RenameObjectInput = z.infer<typeof renameObjectInputSchema>;
export type DropObjectInput = z.infer<typeof dropObjectInputSchema>;
