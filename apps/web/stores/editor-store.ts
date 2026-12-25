import type {
  EditorTab,
  ExplainPlanNode,
  MessageEntry,
  OutputLogEntry,
  QueryHistoryItem,
  QueryResult,
  TransactionMode,
} from "@datagrip/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { INITIAL_TABS } from "@/constants/mock-database";
import { parseExplainRows } from "@/lib/database/explain-parser";
import { safeLocalStorage } from "@/lib/safe-storage";
import { formatSql } from "@/lib/sql-formatter";
import { useConnectionStore } from "@/stores/connection-store";
import { usePreferencesStore } from "@/stores/preferences-store";

// Non-serializable abort controller & execution ID kept outside persisted state
let activeAbortController: AbortController | null = null;
let activeExecutionId: string | null = null;

interface EditorState {
  tabs: EditorTab[];
  activeTabId: string;
  isExecuting: boolean;
  isLoadingPage: boolean;
  transactionMode: TransactionMode;
  activeTransactionId: string | null;
  pendingChangesCount: number;
  activeResult: QueryResult | null;
  activeExplainPlan: ExplainPlanNode | null;
  outputLogs: OutputLogEntry[];
  messages: MessageEntry[];
  history: QueryHistoryItem[];

  setActiveTab: (tabId: string) => void;
  updateTabContent: (tabId: string, content: string) => void;
  updateCursorPosition: (tabId: string, line: number, column: number) => void;
  openNewConsole: (
    connectionId?: string,
    database?: string,
    schema?: string,
    initialSql?: string,
    title?: string,
  ) => void;
  openTableTab: (
    connectionId: string,
    database: string,
    schema: string,
    tableName: string,
  ) => void;
  closeTab: (tabId: string) => void;
  saveActiveTab: () => void;
  formatActiveTab: () => void;
  setTransactionMode: (mode: TransactionMode) => Promise<void>;
  beginTransaction: () => Promise<boolean>;
  commitTransaction: () => Promise<boolean>;
  rollbackTransaction: () => Promise<boolean>;
  runQuery: (
    sqlOverride?: string,
    mode?: "query" | "explain" | "explain_analyze",
  ) => Promise<void>;
  loadResultPage: (offset: number) => Promise<void>;
  stopExecution: () => Promise<void>;
  clearOutput: () => void;
}

export const useEditorStore = create<EditorState>()(
  persist(
    (set, get) => ({
      tabs: INITIAL_TABS,
      activeTabId: INITIAL_TABS[0].id,
      isExecuting: false,
      isLoadingPage: false,
      transactionMode: "auto",
      activeTransactionId: null,
      pendingChangesCount: 0,
      activeResult: null,
      activeExplainPlan: null,
      outputLogs: [],
      messages: [],
      history: [],

      setActiveTab: (tabId) => {
        const tab = get().tabs.find((t) => t.id === tabId);
        set({
          activeTabId: tabId,
          activeResult: tab?.lastResult ?? null,
          activeExplainPlan: tab?.explainPlan ?? null,
        });
      },

      updateTabContent: (tabId, content) =>
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === tabId ? { ...t, content, isDirty: true } : t,
          ),
        })),

      updateCursorPosition: (tabId, cursorLine, cursorColumn) =>
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === tabId ? { ...t, cursorLine, cursorColumn } : t,
          ),
        })),

      openNewConsole: (connectionId, database, schema, initialSql, title) => {
        const connState = useConnectionStore.getState();
        const cid = connectionId ?? connState.activeConnectionId;
        const db = database ?? connState.activeDatabase;
        const sch = schema ?? connState.activeSchema;
        const consoleCount = get().tabs.filter((t) => t.type === "console").length + 1;
        const newTab: EditorTab = {
          id: `tab-${Date.now()}`,
          title: title ?? `console_${consoleCount}.sql`,
          type: "console",
          connectionId: cid,
          database: db,
          schema: sch,
          content:
            initialSql ??
            `-- Query Console (${db || "no database"}${sch ? `.${sch}` : ""})\n`,
          isDirty: false,
          cursorLine: 1,
          cursorColumn: 1,
        };
        set((state) => ({
          tabs: [...state.tabs, newTab],
          activeTabId: newTab.id,
        }));
      },

      openTableTab: (connectionId, database, schema, tableName) => {
        const existing = get().tabs.find(
          (t) =>
            t.type === "table" &&
            t.connectionId === connectionId &&
            t.database === database &&
            t.schema === schema &&
            t.tableName === tableName,
        );
        const sql = `SELECT * FROM "${schema}"."${tableName}" LIMIT 100;\n`;
        if (existing) {
          set({ activeTabId: existing.id });
          void get().runQuery(sql);
          return;
        }
        const newTab: EditorTab = {
          id: `tab-tbl-${Date.now()}`,
          title: `${tableName} [${schema}]`,
          type: "table",
          connectionId,
          database,
          schema,
          tableName,
          content: sql,
          isDirty: false,
          cursorLine: 1,
          cursorColumn: 1,
        };
        set((state) => ({
          tabs: [...state.tabs, newTab],
          activeTabId: newTab.id,
        }));
        void get().runQuery(sql);
      },

      closeTab: (tabId) => {
        set((state) => {
          if (state.tabs.length <= 1) return state;
          const idx = state.tabs.findIndex((t) => t.id === tabId);
          const remaining = state.tabs.filter((t) => t.id !== tabId);
          const nextActive =
            state.activeTabId === tabId
              ? (remaining[Math.max(0, idx - 1)]?.id ?? remaining[0].id)
              : state.activeTabId;
          return { tabs: remaining, activeTabId: nextActive };
        });
      },

      saveActiveTab: () => {
        const { activeTabId } = get();
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === activeTabId ? { ...t, isDirty: false } : t,
          ),
        }));
      },

      formatActiveTab: () => {
        const { tabs, activeTabId } = get();
        const tab = tabs.find((t) => t.id === activeTabId);
        if (!tab) return;
        const conn = useConnectionStore
          .getState()
          .connections.find((c) => c.id === tab.connectionId);
        const formatted = formatSql(tab.content, {
          engine: conn?.engine ?? "postgresql",
        });
        set((state) => ({
          tabs: state.tabs.map((t) =>
            t.id === activeTabId ? { ...t, content: formatted, isDirty: true } : t,
          ),
        }));
      },

      setTransactionMode: async (mode) => {
        if (mode === "auto" && get().activeTransactionId) {
          await get().rollbackTransaction();
        }
        set({ transactionMode: mode });
      },

      beginTransaction: async () => {
        const { tabs, activeTabId, activeTransactionId } = get();
        if (activeTransactionId) return true;
        const activeTab = tabs.find((t) => t.id === activeTabId);
        const connStore = useConnectionStore.getState();
        const connection = connStore.connections.find(
          (c) => c.id === (activeTab?.connectionId || connStore.activeConnectionId),
        );
        if (connection?.status !== "connected") return false;

        const database =
          activeTab?.database || connStore.activeDatabase || connection.database;
        const schema = activeTab?.schema || connStore.activeSchema || "public";

        const res = await fetch("/api/db/transaction", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "begin",
            connectionId: connection.id,
            database,
            schema,
          }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          transactionId?: string;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.transactionId) {
          const now = new Date().toLocaleTimeString();
          set((state) => ({
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: "error",
                source: "Transaction",
                message: data.error || "Failed to begin transaction",
              },
              ...state.messages,
            ],
          }));
          return false;
        }

        const now = new Date().toLocaleTimeString();
        set((state) => ({
          activeTransactionId: data.transactionId!,
          outputLogs: [
            {
              id: `log-${Date.now()}`,
              timestamp: now,
              connectionName: connection.name,
              sql: "BEGIN;",
              durationMs: 1,
              status: "info",
              summary: `Transaction started (${data.transactionId})`,
            },
            ...state.outputLogs,
          ],
        }));
        return true;
      },

      commitTransaction: async () => {
        const txId = get().activeTransactionId;
        if (!txId) return false;
        const res = await fetch("/api/db/transaction", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "commit", transactionId: txId }),
        });
        const data = (await res.json()) as { ok: boolean; error?: string };
        const now = new Date().toLocaleTimeString();
        if (!res.ok || !data.ok) {
          set((state) => ({
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: "error",
                source: "Transaction",
                message: data.error || "COMMIT failed",
              },
              ...state.messages,
            ],
          }));
          return false;
        }

        set((state) => ({
          activeTransactionId: null,
          pendingChangesCount: 0,
          outputLogs: [
            {
              id: `log-${Date.now()}`,
              timestamp: now,
              connectionName: "Transaction",
              sql: "COMMIT;",
              durationMs: 1,
              status: "info",
              summary: "Transaction committed on server",
            },
            ...state.outputLogs,
          ],
        }));
        return true;
      },

      rollbackTransaction: async () => {
        const txId = get().activeTransactionId;
        if (!txId) return false;
        const res = await fetch("/api/db/transaction", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "rollback", transactionId: txId }),
        });
        const data = (await res.json()) as { ok: boolean; error?: string };
        const now = new Date().toLocaleTimeString();
        if (!res.ok || !data.ok) {
          set((state) => ({
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: "error",
                source: "Transaction",
                message: data.error || "ROLLBACK failed",
              },
              ...state.messages,
            ],
          }));
          return false;
        }

        set((state) => ({
          activeTransactionId: null,
          pendingChangesCount: 0,
          outputLogs: [
            {
              id: `log-${Date.now()}`,
              timestamp: now,
              connectionName: "Transaction",
              sql: "ROLLBACK;",
              durationMs: 1,
              status: "info",
              summary: "Transaction rolled back on server",
            },
            ...state.outputLogs,
          ],
        }));
        return true;
      },

      runQuery: async (sqlOverride, mode = "query") => {
        if (get().isExecuting) return;
        const { tabs, activeTabId, transactionMode } = get();
        const activeTab = tabs.find((t) => t.id === activeTabId);
        const connStore = useConnectionStore.getState();
        const connection = connStore.connections.find(
          (c) => c.id === (activeTab?.connectionId || connStore.activeConnectionId),
        );

        const now = new Date().toLocaleTimeString();

        if (connection?.status !== "connected") {
          const msg = !connection
            ? "No active data source. Add and connect a database server first."
            : `Data source "${connection.name}" is disconnected. Reconnect to execute queries.`;
          set((state) => ({
            isExecuting: false,
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: "warning",
                source: connection?.name ?? "SQL Editor",
                message: msg,
              },
              ...state.messages,
            ],
          }));
          return;
        }

        let sqlToRun = (sqlOverride ?? activeTab?.content ?? "").trim();
        if (!sqlToRun) return;

        if (mode === "explain" && !/^EXPLAIN/i.test(sqlToRun)) {
          sqlToRun =
            connection.engine === "postgresql"
              ? `EXPLAIN (FORMAT JSON) ${sqlToRun}`
              : `EXPLAIN FORMAT=JSON ${sqlToRun}`;
        } else if (mode === "explain_analyze" && !/^EXPLAIN/i.test(sqlToRun)) {
          sqlToRun =
            connection.engine === "postgresql"
              ? `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sqlToRun}`
              : `EXPLAIN ANALYZE ${sqlToRun}`;
        }

        // In manual transaction mode, ensure a pinned transaction is active
        let txId = get().activeTransactionId;
        if (transactionMode === "manual" && !txId) {
          const started = await get().beginTransaction();
          if (!started) return;
          txId = get().activeTransactionId;
        }

        const executionId = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const controller = new AbortController();
        activeAbortController = controller;
        activeExecutionId = executionId;

        set({ isExecuting: true, isLoadingPage: false });

        const database =
          activeTab?.database || connStore.activeDatabase || connection.database;
        const schema = activeTab?.schema || connStore.activeSchema || "public";
        const { queryTimeoutMs: rawTimeoutMs, resultPageSize } =
          usePreferencesStore.getState();
        const timeoutMs = Math.min(Math.max(rawTimeoutMs || 15_000, 500), 55_000);

        try {
          const res = await fetch("/api/db/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              connectionId: connection.id,
              database,
              schema,
              sql: sqlToRun,
              executionId,
              transactionId: txId ?? undefined,
              timeoutMs,
              limit: resultPageSize,
              offset: 0,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            error?: string;
            result?: {
              columns: { name: string; dataType: string }[];
              rows: Record<string, string | number | boolean | null>[];
              rowCount: number;
              affectedRows?: number;
              executionTimeMs: number;
              statusMessage?: string;
              limit?: number;
              offset?: number;
              hasMore?: boolean;
              truncated?: boolean;
              paginated?: boolean;
            };
          };

          if (!res.ok || !data.ok || !data.result) {
            const errMsg = data.error || "Query execution failed";
            set((state) => ({
              isExecuting: false,
              outputLogs: [
                {
                  id: `log-${Date.now()}`,
                  timestamp: now,
                  connectionName: connection.name,
                  sql: sqlToRun.slice(0, 140),
                  durationMs: 0,
                  status: "error",
                  summary: errMsg,
                },
                ...state.outputLogs,
              ],
              messages: [
                {
                  id: `msg-${Date.now()}`,
                  timestamp: now,
                  level: "error",
                  source: connection.name,
                  message: errMsg,
                },
                ...state.messages,
              ],
              history: [
                {
                  id: `hist-${Date.now()}`,
                  sql: sqlToRun,
                  connectionId: connection.id,
                  connectionName: connection.name,
                  schema,
                  executedAt: now,
                  durationMs: 0,
                  rowCount: 0,
                  status: "error",
                  errorMessage: errMsg,
                },
                ...state.history,
              ],
            }));
            return;
          }

          const parsedPlan =
            mode === "explain" || mode === "explain_analyze"
              ? parseExplainRows(connection.engine, data.result.rows)
              : null;

          const fromMatch = sqlToRun.match(
            /\bFROM\s+(?:"?([a-zA-Z_][\w]*)"?\.)?"?([a-zA-Z_][\w]*)"?/i,
          );
          const inferredSchema = fromMatch?.[1] || schema;
          const inferredTable = activeTab?.tableName || fromMatch?.[2];

          const queryResult: QueryResult = {
            id: `res-${Date.now()}`,
            query: sqlToRun,
            columns: data.result.columns,
            rows: data.result.rows,
            rowCount: data.result.rowCount,
            affectedRows: data.result.affectedRows,
            executionTimeMs: data.result.executionTimeMs,
            executedAt: now,
            connectionId: connection.id,
            schema: inferredSchema,
            tableName: inferredTable,
            statusMessage: data.result.statusMessage,
            limit: data.result.limit,
            offset: data.result.offset,
            hasMore: data.result.hasMore,
            truncated: data.result.truncated,
            paginated: data.result.paginated,
          };

          set((state) => ({
            isExecuting: false,
            activeResult: queryResult,
            activeExplainPlan: parsedPlan ?? state.activeExplainPlan,
            pendingChangesCount: txId
              ? state.pendingChangesCount + 1
              : state.pendingChangesCount,
            tabs: state.tabs.map((t) =>
              t.id === activeTabId
                ? {
                    ...t,
                    lastResult: queryResult,
                    explainPlan: parsedPlan ?? t.explainPlan,
                  }
                : t,
            ),
            outputLogs: [
              {
                id: `log-${Date.now()}`,
                timestamp: now,
                connectionName: connection.name,
                sql: sqlToRun.replace(/\s+/g, " ").slice(0, 120),
                durationMs: queryResult.executionTimeMs,
                status: "success",
                summary:
                  queryResult.statusMessage ??
                  `${queryResult.rowCount} rows retrieved in ${queryResult.executionTimeMs} ms`,
              },
              ...state.outputLogs,
            ],
            history: [
              {
                id: `hist-${Date.now()}`,
                sql: sqlToRun,
                connectionId: connection.id,
                connectionName: connection.name,
                schema,
                executedAt: now,
                durationMs: queryResult.executionTimeMs,
                rowCount: queryResult.rowCount,
                status: "success",
              },
              ...state.history,
            ],
          }));
        } catch (err) {
          const isAbort = err instanceof DOMException && err.name === "AbortError";
          const errMsg = isAbort
            ? "Query cancelled by user."
            : err instanceof Error
              ? err.message
              : "Network error";
          set((state) => ({
            isExecuting: false,
            outputLogs: [
              {
                id: `log-${Date.now()}`,
                timestamp: now,
                connectionName: connection.name,
                sql: sqlToRun.slice(0, 120),
                durationMs: 0,
                status: isAbort ? "info" : "error",
                summary: errMsg,
              },
              ...state.outputLogs,
            ],
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: isAbort ? "warning" : "error",
                source: connection.name,
                message: errMsg,
              },
              ...state.messages,
            ],
          }));
        } finally {
          if (activeExecutionId === executionId) {
            activeAbortController = null;
            activeExecutionId = null;
          }
        }
      },

      loadResultPage: async (offset) => {
        const state = get();
        const result = state.activeResult;
        if (!result || state.isExecuting) return;

        const connStore = useConnectionStore.getState();
        const connection = connStore.connections.find(
          (c) => c.id === result.connectionId,
        );
        const activeTab = state.tabs.find((t) => t.id === state.activeTabId);
        const now = new Date().toLocaleTimeString();

        if (connection?.status !== "connected") {
          set((prev) => ({
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: "warning",
                source: connection?.name ?? "SQL Editor",
                message: "Reconnect the data source to load more result rows.",
              },
              ...prev.messages,
            ],
          }));
          return;
        }

        const database =
          activeTab?.database || connStore.activeDatabase || connection.database;
        const schema =
          activeTab?.schema || result.schema || connStore.activeSchema || "public";
        const txId =
          state.transactionMode === "manual" ? state.activeTransactionId : null;
        const { queryTimeoutMs: rawTimeoutMs, resultPageSize } =
          usePreferencesStore.getState();
        const queryTimeoutMs = Math.min(Math.max(rawTimeoutMs || 15_000, 500), 55_000);
        const safeOffset = Math.max(0, Math.floor(offset));
        const executionId = `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const controller = new AbortController();
        activeAbortController = controller;
        activeExecutionId = executionId;

        set({ isExecuting: true, isLoadingPage: true });

        try {
          const res = await fetch("/api/db/query", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              connectionId: connection.id,
              database,
              schema,
              sql: result.query,
              executionId,
              transactionId: txId ?? undefined,
              timeoutMs: queryTimeoutMs,
              limit: resultPageSize,
              offset: safeOffset,
            }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            error?: string;
            result?: {
              columns: { name: string; dataType: string }[];
              rows: Record<string, string | number | boolean | null>[];
              rowCount: number;
              affectedRows?: number;
              executionTimeMs: number;
              statusMessage?: string;
              limit?: number;
              offset?: number;
              hasMore?: boolean;
              truncated?: boolean;
              paginated?: boolean;
            };
          };

          if (activeExecutionId !== executionId) return;

          if (!res.ok || !data.ok || !data.result) {
            const errMsg = data.error || "Failed to load result page";
            set((prev) => ({
              isExecuting: false,
              isLoadingPage: false,
              outputLogs: [
                {
                  id: `log-${Date.now()}`,
                  timestamp: now,
                  connectionName: connection.name,
                  sql: result.query.replace(/\s+/g, " ").slice(0, 120),
                  durationMs: 0,
                  status: "error",
                  summary: errMsg,
                },
                ...prev.outputLogs,
              ],
              messages: [
                {
                  id: `msg-${Date.now()}`,
                  timestamp: now,
                  level: "error",
                  source: connection.name,
                  message: errMsg,
                },
                ...prev.messages,
              ],
            }));
            return;
          }

          if (activeExecutionId !== executionId) return;

          const queryResult: QueryResult = {
            ...result,
            id: `res-${Date.now()}`,
            columns: data.result.columns,
            rows: data.result.rows,
            rowCount: data.result.rowCount,
            affectedRows: data.result.affectedRows ?? result.affectedRows,
            executionTimeMs: data.result.executionTimeMs,
            statusMessage: data.result.statusMessage ?? result.statusMessage,
            limit: data.result.limit,
            offset: data.result.offset,
            hasMore: data.result.hasMore,
            truncated: data.result.truncated,
            paginated: data.result.paginated,
          };

          set((prev) => ({
            isExecuting: false,
            isLoadingPage: false,
            activeResult: queryResult,
            tabs: prev.tabs.map((t) =>
              t.id === state.activeTabId ? { ...t, lastResult: queryResult } : t,
            ),
            outputLogs: [
              {
                id: `log-${Date.now()}`,
                timestamp: now,
                connectionName: connection.name,
                sql: result.query.replace(/\s+/g, " ").slice(0, 120),
                durationMs: queryResult.executionTimeMs,
                status: "success",
                summary: `Loaded rows ${(queryResult.offset ?? 0) + 1}-${(queryResult.offset ?? 0) + queryResult.rowCount}${queryResult.hasMore ? " (more rows available)" : ""}`,
              },
              ...prev.outputLogs,
            ],
          }));
        } catch (err) {
          const isAbort = err instanceof DOMException && err.name === "AbortError";
          const errMsg = isAbort
            ? "Query cancelled by user."
            : err instanceof Error
              ? err.message
              : "Network error";
          set((prev) => ({
            isExecuting: false,
            isLoadingPage: false,
            messages: [
              {
                id: `msg-${Date.now()}`,
                timestamp: now,
                level: isAbort ? "warning" : "error",
                source: connection.name,
                message: errMsg,
              },
              ...prev.messages,
            ],
          }));
        } finally {
          if (activeExecutionId === executionId) {
            activeAbortController = null;
            activeExecutionId = null;
          }
        }
      },

      stopExecution: async () => {
        const execId = activeExecutionId;
        if (activeAbortController) {
          activeAbortController.abort();
          activeAbortController = null;
        }
        activeExecutionId = null;
        set({ isExecuting: false, isLoadingPage: false });
        if (execId) {
          await fetch("/api/db/query/cancel", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ executionId: execId }),
          }).catch(() => {});
        }
      },

      clearOutput: () => set({ outputLogs: [] }),
    }),
    {
      name: "datagrip-editor",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        tabs: state.tabs.map((t) => ({
          ...t,
          lastResult: undefined,
          explainPlan: undefined,
        })),
        activeTabId: state.activeTabId,
        transactionMode: state.transactionMode,
        history: state.history.slice(0, 100),
      }),
      migrate: (persisted) => {
        if (!persisted || typeof persisted !== "object") {
          return { tabs: INITIAL_TABS, activeTabId: INITIAL_TABS[0].id, history: [] };
        }
        return persisted as Partial<EditorState>;
      },
    },
  ),
);
