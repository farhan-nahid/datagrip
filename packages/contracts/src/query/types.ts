import type { z } from "zod";
import type {
  backendQueryResultSchema,
  queryExecuteResponseSchema,
  queryResultColumnSchema,
  queryResultSchema,
} from "./schemas";

export type QueryResultColumn = z.infer<typeof queryResultColumnSchema>;
export type BackendQueryResult = z.infer<typeof backendQueryResultSchema>;
export type QueryResult = z.infer<typeof queryResultSchema>;
export type QueryExecuteResponse = z.infer<typeof queryExecuteResponseSchema>;

export interface ExplainPlanNode {
  id: string;
  operation: string;
  relation?: string;
  costStartup: number;
  costTotal: number;
  rows: number;
  width: number;
  actualTimeMs?: number;
  actualRows?: number;
  loops?: number;
  filter?: string;
  indexName?: string;
  children: ExplainPlanNode[];
}

export interface OutputLogEntry {
  id: string;
  timestamp: string;
  connectionName: string;
  sql: string;
  durationMs: number;
  status: "success" | "error" | "info";
  summary: string;
}

export interface MessageEntry {
  id: string;
  timestamp: string;
  level: "info" | "warning" | "error";
  source: string;
  message: string;
}

export interface QueryHistoryItem {
  id: string;
  sql: string;
  connectionId: string;
  connectionName: string;
  schema: string;
  executedAt: string;
  durationMs: number;
  rowCount: number;
  status: "success" | "error";
  errorMessage?: string;
}

export interface EditorTab {
  id: string;
  title: string;
  type: "console" | "table" | "ddl";
  connectionId: string;
  schema: string;
  database: string;
  content: string;
  isDirty: boolean;
  tableName?: string;
  cursorLine: number;
  cursorColumn: number;
  lastResult?: QueryResult;
  explainPlan?: ExplainPlanNode;
}
