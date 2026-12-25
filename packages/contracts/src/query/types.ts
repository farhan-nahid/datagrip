import type { RowRecord } from "../common/primitives";

export interface QueryResultColumn {
  name: string;
  dataType: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
}

export interface BackendQueryResult {
  columns: QueryResultColumn[];
  rows: RowRecord[];
  rowCount: number;
  affectedRows?: number;
  executionTimeMs: number;
  statusMessage?: string;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
  truncated?: boolean;
  paginated?: boolean;
}

export interface QueryResult {
  id: string;
  query: string;
  columns: QueryResultColumn[];
  rows: RowRecord[];
  rowCount: number;
  executionTimeMs: number;
  executedAt: string;
  connectionId: string;
  schema: string;
  tableName?: string;
  affectedRows?: number;
  statusMessage?: string;
  limit?: number;
  offset?: number;
  hasMore?: boolean;
  truncated?: boolean;
  paginated?: boolean;
}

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

export interface QueryExecuteResponse {
  ok: true;
  result: BackendQueryResult;
}
