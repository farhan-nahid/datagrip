import { z } from "zod";

export const databaseEngineSchema = z.enum([
  "postgresql",
  "mysql",
  "mariadb",
  "sqlite",
  "mssql",
  "mongodb",
]);

export type DatabaseEngine = z.infer<typeof databaseEngineSchema>;

export const sslModeSchema = z.enum(["disable", "require", "verify-ca", "verify-full"]);

export type SslMode = z.infer<typeof sslModeSchema>;

export const cellValueSchema = z.union([
  z.string(),
  z.number().refine((n) => Number.isFinite(n), "Number must be finite"),
  z.boolean(),
  z.null(),
]);

export type CellValue = z.infer<typeof cellValueSchema>;

export type RowRecord = Record<string, CellValue>;

export type ConnectionStatus = "connected" | "disconnected" | "connecting" | "error";

export type TransactionMode = "auto" | "manual";

export type IntrospectionLevel = 1 | 2 | 3 | 4 | "custom";
