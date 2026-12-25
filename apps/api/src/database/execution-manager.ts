import type {
  BackendQueryResult,
  RowRecord,
  ServerConnectionConfig,
} from "@datagrip/contracts";
import type { PoolConnection } from "mysql2/promise";
import type { PoolClient } from "pg";
import { quotePgIdent } from "./adapters/database-adapter";
import { rowToRecord } from "./adapters/row-mapping";
import { getMysqlPool, getPgPool } from "./connection-manager";
import {
  applyResultPagination,
  type ResolvedQueryPage,
  resolveQueryPage,
  wrapSqlForPagination,
} from "./query-pagination";

export const TRANSACTION_MAX_IDLE_MS = 10 * 60 * 1000;
export const DEFAULT_QUERY_TIMEOUT_MS = 30_000;
export const SERVERLESS_MAX_QUERY_TIMEOUT_MS = 55_000;

export function resolveQueryTimeoutMs(timeoutMs?: number): number {
  const isServerless =
    process.env.VERCEL === "1" || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const maxAllowed = isServerless ? SERVERLESS_MAX_QUERY_TIMEOUT_MS : 300_000;
  if (typeof timeoutMs !== "number" || !Number.isFinite(timeoutMs)) {
    return Math.min(DEFAULT_QUERY_TIMEOUT_MS, maxAllowed);
  }
  return Math.min(Math.max(Math.floor(timeoutMs), 500), maxAllowed);
}

interface ActiveQueryEntry {
  executionId: string;
  sessionId: string;
  connectionId: string;
  database: string;
  engine: "postgresql" | "mysql" | "mariadb";
  backendPid?: number;
  mysqlThreadId?: number;
  cancelled: boolean;
  cancelRequested: boolean;
  config: ServerConnectionConfig;
}

export interface ManagedTransaction {
  id: string;
  sessionId: string;
  connectionId: string;
  database: string;
  schema?: string;
  engine: "postgresql" | "mysql" | "mariadb";
  status: "active" | "committed" | "rolled_back";
  createdAt: number;
  pgClient?: PoolClient;
  mysqlConn?: PoolConnection;
  cleanupTimer: ReturnType<typeof setTimeout>;
  config: ServerConnectionConfig;
  backendPid?: number;
  mysqlThreadId?: number;
  originalPgSearchPath?: string;
  basePgStatementTimeout?: string;
  baseMysqlTimeout?: string;
}

interface GlobalExecutionStore {
  activeQueries: Map<string, ActiveQueryEntry>;
  transactions: Map<string, ManagedTransaction>;
}

const globalForExec = globalThis as unknown as {
  __datagripApiExecStore?: GlobalExecutionStore;
};
const execStore: GlobalExecutionStore = globalForExec.__datagripApiExecStore ?? {
  activeQueries: new Map(),
  transactions: new Map(),
};
if (!globalForExec.__datagripApiExecStore) {
  globalForExec.__datagripApiExecStore = execStore;
}

function isConnectionLossError(
  error: unknown,
  engine: "postgresql" | "mysql" | "mariadb",
): boolean {
  const err = error as {
    code?: string;
    errno?: number;
    fatal?: boolean;
    message?: string;
  } | null;
  if (!err) return false;
  const code = String(err.code ?? "");
  if (engine === "postgresql") {
    return (
      [
        "57P01",
        "57P02",
        "57P03",
        "08000",
        "08003",
        "08006",
        "08001",
        "08004",
        "08007",
        "ECONNRESET",
        "EPIPE",
        "ETIMEDOUT",
      ].includes(code) ||
      /connection terminated|connection closed|not queryable/i.test(
        String(err.message ?? ""),
      )
    );
  }
  return (
    [
      "PROTOCOL_CONNECTION_LOST",
      "ECONNRESET",
      "EPIPE",
      "ETIMEDOUT",
      "ECONNREFUSED",
      "ER_SERVER_SHUTDOWN",
    ].includes(code) ||
    err.fatal === true ||
    err.errno === 2006 ||
    err.errno === 1927 ||
    err.errno === 2013 ||
    err.errno === 1053 ||
    /connection was killed|connection lost|server closed the connection/i.test(
      String(err.message ?? ""),
    )
  );
}

function isUserCancellationError(
  error: unknown,
  engine: "postgresql" | "mysql" | "mariadb",
): boolean {
  const err = error as { code?: string; errno?: number; message?: string } | null;
  if (!err) return false;
  const code = String(err.code ?? "");
  const message = String(err.message ?? "");
  if (engine === "postgresql") {
    if (code !== "57014") return false;
    // statement_timeout also uses SQLSTATE 57014; only map explicit user
    // cancellation (pg_cancel_backend) to the cancellation message.
    return /user request/i.test(message) && !/statement timeout/i.test(message);
  }
  return code === "ER_QUERY_INTERRUPTED" || err.errno === 1317;
}

function mysqlTimeoutVariable(engine: "postgresql" | "mysql" | "mariadb"): string {
  return engine === "mariadb" ? "max_statement_time" : "max_execution_time";
}

function mysqlTimeoutAssignment(engine: "mysql" | "mariadb", timeoutMs: number): string {
  const safeMs = Math.floor(timeoutMs);
  if (engine === "mariadb") {
    return `SET SESSION max_statement_time = ${(safeMs / 1000).toFixed(3)}`;
  }
  return `SET SESSION max_execution_time = ${safeMs}`;
}

function parseMysqlTimeoutValue(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? String(parsed) : "0";
}

function normalizeMysqlTimeoutForRestore(raw: string): string {
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? String(parsed) : "0";
}

function formatPgResult(
  res: {
    fields?: Array<{ name: string; dataTypeID?: number }>;
    rows?: Record<string, unknown>[];
    rowCount?: number | null;
    command?: string;
  },
  start: number,
  statusPrefix?: string,
): BackendQueryResult {
  const executionTimeMs = Math.max(1, Math.round(performance.now() - start));
  const columns = (res.fields ?? []).map((f) => ({
    name: f.name,
    dataType: String(f.dataTypeID ?? ""),
  }));
  const rows: RowRecord[] = (res.rows ?? []).map((row) => rowToRecord(row));
  return {
    columns,
    rows,
    rowCount: rows.length,
    affectedRows: res.rowCount ?? undefined,
    executionTimeMs,
    statusMessage:
      rows.length === 0 && res.command
        ? statusPrefix
          ? `${res.command} (${statusPrefix}, ${res.rowCount ?? 0} rows affected)`
          : `${res.command} completed (${res.rowCount ?? 0} rows affected)`
        : undefined,
  };
}

function formatMysqlResult(
  rawRows: unknown,
  fields: Array<{ name: string }> | undefined,
  start: number,
  statusPrefix?: string,
): BackendQueryResult {
  const executionTimeMs = Math.max(1, Math.round(performance.now() - start));
  if (Array.isArray(rawRows)) {
    const cols = (fields ?? []).map((f) => ({ name: f.name, dataType: "mysql" }));
    const rows: RowRecord[] = (rawRows as Record<string, unknown>[]).map((row) =>
      rowToRecord(row),
    );
    return { columns: cols, rows, rowCount: rows.length, executionTimeMs };
  }
  const okPacket = rawRows as { affectedRows?: number };
  const affected = okPacket.affectedRows ?? 0;
  return {
    columns: [{ name: "status", dataType: "text" }],
    rows: [
      {
        status: statusPrefix
          ? `OK (${statusPrefix}, ${affected} rows affected)`
          : `OK (${affected} rows affected)`,
      },
    ],
    rowCount: 1,
    affectedRows: okPacket.affectedRows,
    executionTimeMs,
  };
}

async function restorePgSession(
  client: PoolClient,
  originalStatementTimeout: string,
  originalSearchPath: string,
): Promise<boolean> {
  try {
    await client.query(
      "SELECT set_config('statement_timeout', $1, false), set_config('search_path', $2, false)",
      [originalStatementTimeout, originalSearchPath],
    );
    return true;
  } catch {
    return false;
  }
}

function registerActiveQuery(entry: ActiveQueryEntry): void {
  execStore.activeQueries.set(entry.executionId, entry);
}

function scheduleTransactionCleanup(
  txId: string,
  sessionId: string,
): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    void rollbackManagedTransaction(txId, sessionId).catch(() => {});
  }, TRANSACTION_MAX_IDLE_MS);
  if (typeof timer === "object" && timer && "unref" in timer) {
    (timer as { unref?: () => void }).unref?.();
  }
  return timer;
}

function touchManagedTransaction(tx: ManagedTransaction): void {
  if (tx.status !== "active") return;
  if (execStore.transactions.get(tx.id) !== tx) return;
  clearTimeout(tx.cleanupTimer);
  tx.cleanupTimer = scheduleTransactionCleanup(tx.id, tx.sessionId);
}

function destroyManagedTransaction(txId: string): void {
  const tx = execStore.transactions.get(txId);
  if (!tx) return;
  clearTimeout(tx.cleanupTimer);
  execStore.transactions.delete(txId);
  try {
    if (tx.pgClient) tx.pgClient.release(true);
    else if (tx.mysqlConn) tx.mysqlConn.destroy();
  } catch {
    // Connection is already unusable.
  }
}

export async function executeManagedQuery(params: {
  config: ServerConnectionConfig;
  sessionId: string;
  database: string;
  schema?: string;
  sql: string;
  executionId?: string;
  transactionId?: string;
  timeoutMs?: number;
  limit?: number;
  offset?: number;
}): Promise<BackendQueryResult & { cancelled?: boolean }> {
  const {
    config,
    sessionId,
    database,
    schema,
    sql,
    executionId,
    transactionId,
    timeoutMs,
    limit,
    offset,
  } = params;
  const page = resolveQueryPage(limit, offset);
  const effectiveTimeoutMs =
    timeoutMs !== undefined ? resolveQueryTimeoutMs(timeoutMs) : undefined;

  // If running inside an active pinned transaction
  if (transactionId) {
    const tx = execStore.transactions.get(transactionId);
    if (
      !tx ||
      tx.sessionId !== sessionId ||
      tx.connectionId !== config.id ||
      tx.status !== "active"
    ) {
      throw new Error("Transaction is not active or unauthorized.");
    }
    return runOnPinnedTransaction(
      tx,
      sessionId,
      sql,
      executionId,
      effectiveTimeoutMs,
      page,
    );
  }

  const execId =
    executionId || `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (config.engine === "postgresql") {
    const prepared = wrapSqlForPagination(sql, "postgresql", page.limit + 1, page.offset);
    const pool = getPgPool(config, database || config.database || "postgres");
    const client = await pool.connect();
    const start = performance.now();
    let destroyClient = false;
    let entry: ActiveQueryEntry | undefined;
    let originalStatementTimeout = "0";
    let originalSearchPath = '"$user", public';
    let stateCaptured = false;
    let stateChanged = false;
    try {
      const stateRes = await client.query<{
        pid: number;
        statement_timeout: string;
        search_path: string;
      }>(
        "SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS statement_timeout, current_setting('search_path') AS search_path",
      );
      const pid = stateRes.rows[0]?.pid;
      originalStatementTimeout = stateRes.rows[0]?.statement_timeout ?? "0";
      originalSearchPath = stateRes.rows[0]?.search_path ?? '"$user", public';
      stateCaptured = true;

      entry = {
        executionId: execId,
        sessionId,
        connectionId: config.id,
        database,
        engine: "postgresql",
        backendPid: pid,
        cancelled: false,
        cancelRequested: false,
        config,
      };
      registerActiveQuery(entry);

      if (effectiveTimeoutMs !== undefined && effectiveTimeoutMs >= 500) {
        await client.query("SELECT set_config('statement_timeout', $1, false)", [
          String(effectiveTimeoutMs),
        ]);
        stateChanged = true;
      }
      if (schema) {
        await client.query("SELECT set_config('search_path', $1, false)", [
          `${quotePgIdent(schema)}, public`,
        ]);
        stateChanged = true;
      }

      let res: Parameters<typeof formatPgResult>[0] | undefined;
      let queryError: unknown;
      try {
        res = prepared.wrapped
          ? await client.query(prepared.sql, prepared.params)
          : await client.query(sql);
      } catch (err) {
        queryError = err;
      }
      const wasCancelled = entry.cancelled;
      const wasCancelRequested = entry.cancelRequested;
      if (
        queryError &&
        wasCancelRequested &&
        isUserCancellationError(queryError, "postgresql")
      ) {
        entry.cancelled = true;
      }
      execStore.activeQueries.delete(execId);
      entry = undefined;

      if (queryError) {
        if (
          wasCancelled ||
          (wasCancelRequested && isUserCancellationError(queryError, "postgresql"))
        ) {
          throw new Error("Query cancelled by user.");
        }
        throw queryError;
      }
      return applyResultPagination(formatPgResult(res!, start), page, prepared.wrapped);
    } catch (err) {
      if (isConnectionLossError(err, "postgresql")) destroyClient = true;
      if (entry?.cancelled) throw new Error("Query cancelled by user.");
      throw err;
    } finally {
      if (entry) execStore.activeQueries.delete(execId);
      if (stateCaptured && stateChanged && !destroyClient) {
        const restored = await restorePgSession(
          client,
          originalStatementTimeout,
          originalSearchPath,
        );
        if (!restored) destroyClient = true;
      }
      client.release(destroyClient ? true : undefined);
    }
  }

  if (config.engine === "mysql" || config.engine === "mariadb") {
    const prepared = wrapSqlForPagination(
      sql,
      config.engine,
      page.limit + 1,
      page.offset,
    );
    const pool = getMysqlPool(config, database);
    const conn = await pool.getConnection();
    const start = performance.now();
    let destroyConn = false;
    let entry: ActiveQueryEntry | undefined;
    const timeoutVar = mysqlTimeoutVariable(config.engine);
    let originalTimeout = "0";
    let stateCaptured = false;
    let stateChanged = false;
    try {
      const [baseRows] = await conn.query(`SELECT @@SESSION.${timeoutVar} AS v`);
      const baseRow = (baseRows as Array<{ v: unknown }>)[0];
      originalTimeout = parseMysqlTimeoutValue(baseRow?.v);
      stateCaptured = true;

      entry = {
        executionId: execId,
        sessionId,
        connectionId: config.id,
        database,
        engine: config.engine,
        mysqlThreadId: conn.threadId ?? undefined,
        cancelled: false,
        cancelRequested: false,
        config,
      };
      registerActiveQuery(entry);

      if (effectiveTimeoutMs !== undefined && effectiveTimeoutMs >= 500) {
        await conn.query(mysqlTimeoutAssignment(config.engine, effectiveTimeoutMs));
        stateChanged = true;
      }

      let rawRows: unknown;
      let fields: Array<{ name: string }> | undefined;
      let queryError: unknown;
      try {
        [rawRows, fields] = await (prepared.wrapped
          ? conn.query(prepared.sql, prepared.params)
          : conn.query(sql));
      } catch (err) {
        queryError = err;
      }
      const wasCancelled = entry.cancelled;
      const wasCancelRequested = entry.cancelRequested;
      if (
        queryError &&
        wasCancelRequested &&
        isUserCancellationError(queryError, config.engine)
      ) {
        entry.cancelled = true;
      }
      execStore.activeQueries.delete(execId);
      entry = undefined;

      if (queryError) {
        if (
          wasCancelled ||
          (wasCancelRequested && isUserCancellationError(queryError, config.engine))
        ) {
          throw new Error("Query cancelled by user.");
        }
        throw queryError;
      }
      return applyResultPagination(
        formatMysqlResult(rawRows, fields, start),
        page,
        prepared.wrapped,
      );
    } catch (err) {
      if (isConnectionLossError(err, config.engine)) destroyConn = true;
      if (entry?.cancelled) throw new Error("Query cancelled by user.");
      throw err;
    } finally {
      if (entry) execStore.activeQueries.delete(execId);
      if (stateCaptured && stateChanged && !destroyConn) {
        try {
          await conn.query(
            `SET SESSION ${timeoutVar} = ${normalizeMysqlTimeoutForRestore(originalTimeout)}`,
          );
        } catch {
          destroyConn = true;
        }
      }
      if (destroyConn) conn.destroy();
      else conn.release();
    }
  }

  throw new Error(`Unsupported engine "${config.engine}"`);
}

export async function cancelActiveQuery(
  executionId: string,
  sessionId: string,
): Promise<{ ok: boolean; message: string }> {
  const entry = execStore.activeQueries.get(executionId);
  if (!entry) {
    return { ok: false, message: "Query already completed or not found." };
  }
  if (entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: cannot cancel another session's query.");
  }
  if (entry.cancelled) {
    return { ok: true, message: "Cancellation already confirmed for this query." };
  }
  if (entry.cancelRequested) {
    return { ok: false, message: "Cancellation is already in progress for this query." };
  }

  entry.cancelRequested = true;
  try {
    if (entry.engine === "postgresql" && entry.backendPid) {
      const pool = getPgPool(entry.config, entry.database);
      const res = await pool.query<{ cancelled: boolean }>(
        "SELECT pg_cancel_backend($1) AS cancelled",
        [entry.backendPid],
      );
      const cancelled = Boolean(res.rows[0]?.cancelled);
      if (!cancelled) {
        entry.cancelRequested = false;
        return {
          ok: false,
          message: `PostgreSQL backend PID ${entry.backendPid} did not accept cancellation (the query may have already completed).`,
        };
      }
      if (execStore.activeQueries.get(executionId) !== entry && !entry.cancelled) {
        entry.cancelRequested = false;
        return { ok: false, message: "Query already completed or not found." };
      }
      entry.cancelled = true;
      return {
        ok: true,
        message: `Cancelled PostgreSQL backend PID ${entry.backendPid}`,
      };
    }

    if ((entry.engine === "mysql" || entry.engine === "mariadb") && entry.mysqlThreadId) {
      const pool = getMysqlPool(entry.config, entry.database);
      await pool.query("KILL QUERY ?", [entry.mysqlThreadId]);
      // KILL QUERY is accepted by the server for this thread. In MySQL a
      // cancelled SLEEP() can return normally before the KILL reply arrives,
      // so do not downgrade an accepted cancellation to "not found".
      entry.cancelled = true;
      return {
        ok: true,
        message: `Cancelled ${entry.engine === "mariadb" ? "MariaDB" : "MySQL"} thread ${entry.mysqlThreadId}`,
      };
    }

    entry.cancelRequested = false;
    return { ok: false, message: "Backend process ID unavailable for cancellation." };
  } catch (error) {
    entry.cancelRequested = false;
    const message = error instanceof Error ? error.message : "Unknown backend error";
    return {
      ok: false,
      message: `Failed to cancel query: ${message}`,
    };
  }
}

async function runOnPinnedTransaction(
  tx: ManagedTransaction,
  sessionId: string,
  sql: string,
  executionId: string | undefined,
  timeoutMs: number | undefined,
  page: ResolvedQueryPage,
): Promise<BackendQueryResult> {
  const execId =
    executionId || `tx-exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const start = performance.now();

  if (tx.engine === "postgresql" && tx.pgClient) {
    const prepared = wrapSqlForPagination(sql, "postgresql", page.limit + 1, page.offset);
    const client = tx.pgClient;
    const entry: ActiveQueryEntry = {
      executionId: execId,
      sessionId,
      connectionId: tx.connectionId,
      database: tx.database,
      engine: "postgresql",
      backendPid: tx.backendPid,
      cancelled: false,
      cancelRequested: false,
      config: tx.config,
    };
    registerActiveQuery(entry);
    try {
      const effectiveTimeout =
        timeoutMs && timeoutMs >= 500
          ? String(Math.floor(timeoutMs))
          : (tx.basePgStatementTimeout ?? "0");
      let res: Parameters<typeof formatPgResult>[0] | undefined;
      let queryError: unknown;
      try {
        await client.query("SELECT set_config('statement_timeout', $1, true)", [
          effectiveTimeout,
        ]);
        res = prepared.wrapped
          ? await client.query(prepared.sql, prepared.params)
          : await client.query(sql);
      } catch (err) {
        queryError = err;
      }
      const wasCancelled = entry.cancelled;
      const wasCancelRequested = entry.cancelRequested;
      if (
        queryError &&
        wasCancelRequested &&
        isUserCancellationError(queryError, "postgresql")
      ) {
        entry.cancelled = true;
      }
      execStore.activeQueries.delete(execId);

      if (queryError) {
        const connectionLost = isConnectionLossError(queryError, "postgresql");
        if (connectionLost) destroyManagedTransaction(tx.id);
        if (
          wasCancelled ||
          (wasCancelRequested && isUserCancellationError(queryError, "postgresql"))
        ) {
          throw new Error("Query cancelled by user.");
        }
        throw queryError;
      }
      return applyResultPagination(
        formatPgResult(res!, start, "tx active"),
        page,
        prepared.wrapped,
      );
    } finally {
      execStore.activeQueries.delete(execId);
      touchManagedTransaction(tx);
    }
  }

  if ((tx.engine === "mysql" || tx.engine === "mariadb") && tx.mysqlConn) {
    const prepared = wrapSqlForPagination(sql, tx.engine, page.limit + 1, page.offset);
    const conn = tx.mysqlConn;
    const timeoutVar = mysqlTimeoutVariable(tx.engine);
    const entry: ActiveQueryEntry = {
      executionId: execId,
      sessionId,
      connectionId: tx.connectionId,
      database: tx.database,
      engine: tx.engine,
      mysqlThreadId: tx.mysqlThreadId,
      cancelled: false,
      cancelRequested: false,
      config: tx.config,
    };
    registerActiveQuery(entry);
    let txDestroyed = false;
    try {
      let rawRows: unknown;
      let fields: Array<{ name: string }> | undefined;
      let queryError: unknown;
      try {
        if (timeoutMs && timeoutMs >= 500) {
          await conn.query(mysqlTimeoutAssignment(tx.engine, timeoutMs));
        } else if (tx.baseMysqlTimeout !== undefined) {
          await conn.query(
            `SET SESSION ${timeoutVar} = ${normalizeMysqlTimeoutForRestore(tx.baseMysqlTimeout)}`,
          );
        }
        [rawRows, fields] = await (prepared.wrapped
          ? conn.query(prepared.sql, prepared.params)
          : conn.query(sql));
      } catch (err) {
        queryError = err;
      }
      const wasCancelled = entry.cancelled;
      const wasCancelRequested = entry.cancelRequested;
      if (
        queryError &&
        wasCancelRequested &&
        isUserCancellationError(queryError, tx.engine)
      ) {
        entry.cancelled = true;
      }
      execStore.activeQueries.delete(execId);

      if (queryError) {
        if (isConnectionLossError(queryError, tx.engine)) {
          destroyManagedTransaction(tx.id);
          txDestroyed = true;
        }
        if (
          wasCancelled ||
          (wasCancelRequested && isUserCancellationError(queryError, tx.engine))
        ) {
          throw new Error("Query cancelled by user.");
        }
        throw queryError;
      }
      return applyResultPagination(
        formatMysqlResult(rawRows, fields, start, "tx active"),
        page,
        prepared.wrapped,
      );
    } finally {
      execStore.activeQueries.delete(execId);
      if (!txDestroyed && tx.baseMysqlTimeout !== undefined) {
        try {
          await conn.query(
            `SET SESSION ${timeoutVar} = ${normalizeMysqlTimeoutForRestore(tx.baseMysqlTimeout)}`,
          );
        } catch {
          destroyManagedTransaction(tx.id);
        }
      }
      if (!txDestroyed) touchManagedTransaction(tx);
    }
  }

  throw new Error("Transaction client is not available.");
}

export async function beginManagedTransaction(params: {
  config: ServerConnectionConfig;
  sessionId: string;
  database: string;
  schema?: string;
}): Promise<{ transactionId: string; createdAt: number }> {
  const { config, sessionId, database, schema } = params;
  const txId = `tx-${crypto.randomUUID()}`;
  const createdAt = Date.now();

  if (config.engine === "postgresql") {
    const pool = getPgPool(config, database || config.database || "postgres");
    const client = await pool.connect();
    let originalPgSearchPath: string;
    let basePgStatementTimeout: string;
    let backendPid: number;
    try {
      const stateRes = await client.query<{
        pid: number;
        statement_timeout: string;
        search_path: string;
      }>(
        "SELECT pg_backend_pid() AS pid, current_setting('statement_timeout') AS statement_timeout, current_setting('search_path') AS search_path",
      );
      backendPid = stateRes.rows[0]?.pid;
      originalPgSearchPath = stateRes.rows[0]?.search_path ?? '"$user", public';
      basePgStatementTimeout = stateRes.rows[0]?.statement_timeout ?? "0";
      if (schema) {
        await client.query("SELECT set_config('search_path', $1, false)", [
          `${quotePgIdent(schema)}, public`,
        ]);
      }
      await client.query("BEGIN;");
    } catch (err) {
      client.release(true);
      throw err;
    }

    const tx: ManagedTransaction = {
      id: txId,
      sessionId,
      connectionId: config.id,
      database,
      schema,
      engine: "postgresql",
      status: "active",
      createdAt,
      pgClient: client,
      cleanupTimer: scheduleTransactionCleanup(txId, sessionId),
      config,
      backendPid,
      originalPgSearchPath,
      basePgStatementTimeout,
    };
    execStore.transactions.set(txId, tx);
    return { transactionId: txId, createdAt };
  }

  if (config.engine === "mysql" || config.engine === "mariadb") {
    const pool = getMysqlPool(config, database);
    const conn = await pool.getConnection();
    const timeoutVar = mysqlTimeoutVariable(config.engine);
    let baseMysqlTimeout: string;
    try {
      const [baseRows] = await conn.query(`SELECT @@SESSION.${timeoutVar} AS v`);
      const baseRow = (baseRows as Array<{ v: unknown }>)[0];
      baseMysqlTimeout = parseMysqlTimeoutValue(baseRow?.v);
      await conn.beginTransaction();
    } catch (err) {
      conn.destroy();
      throw err;
    }

    const tx: ManagedTransaction = {
      id: txId,
      sessionId,
      connectionId: config.id,
      database,
      schema,
      engine: config.engine,
      status: "active",
      createdAt,
      mysqlConn: conn,
      cleanupTimer: scheduleTransactionCleanup(txId, sessionId),
      config,
      mysqlThreadId: conn.threadId ?? undefined,
      baseMysqlTimeout,
    };
    execStore.transactions.set(txId, tx);
    return { transactionId: txId, createdAt };
  }

  throw new Error(`Transactions not supported for "${config.engine}"`);
}

export async function commitManagedTransaction(
  txId: string,
  sessionId: string,
): Promise<void> {
  await finalizeManagedTransaction(txId, sessionId, "commit");
}

export async function rollbackManagedTransaction(
  txId: string,
  sessionId: string,
): Promise<void> {
  await finalizeManagedTransaction(txId, sessionId, "rollback");
}

async function finalizeManagedTransaction(
  txId: string,
  sessionId: string,
  action: "commit" | "rollback",
): Promise<void> {
  const tx = execStore.transactions.get(txId);
  if (!tx) throw new Error("No active transaction found.");
  if (tx.sessionId !== sessionId) throw new Error("Unauthorized transaction access.");

  clearTimeout(tx.cleanupTimer);
  let failure: unknown;
  let destroy = false;

  try {
    if (tx.pgClient) {
      try {
        const res = await tx.pgClient.query(
          action === "commit" ? "COMMIT;" : "ROLLBACK;",
        );
        if (action === "commit" && res.command === "ROLLBACK") {
          // PostgreSQL silently turns COMMIT into ROLLBACK for an aborted
          // transaction. Never report that as a successful commit.
          tx.status = "rolled_back";
          failure = new Error(
            "Transaction was aborted by an earlier statement and was rolled back instead of committed.",
          );
        } else {
          tx.status = action === "commit" ? "committed" : "rolled_back";
        }
      } catch (err) {
        failure = err;
        destroy = true;
        if (action === "commit") {
          await tx.pgClient.query("ROLLBACK;").catch(() => {
            destroy = true;
          });
        }
      }
      if (!destroy && tx.originalPgSearchPath !== undefined) {
        const restored = await restorePgSession(
          tx.pgClient,
          tx.basePgStatementTimeout ?? "0",
          tx.originalPgSearchPath,
        );
        if (!restored) destroy = true;
      }
    } else if (tx.mysqlConn) {
      try {
        if (action === "commit") await tx.mysqlConn.commit();
        else await tx.mysqlConn.rollback();
        tx.status = action === "commit" ? "committed" : "rolled_back";
      } catch (err) {
        failure = err;
        destroy = true;
        if (action === "commit") {
          await tx.mysqlConn.rollback().catch(() => {
            destroy = true;
          });
        }
      }
      if (!destroy && tx.baseMysqlTimeout !== undefined) {
        const timeoutVar = mysqlTimeoutVariable(tx.engine);
        try {
          await tx.mysqlConn.query(
            `SET SESSION ${timeoutVar} = ${normalizeMysqlTimeoutForRestore(tx.baseMysqlTimeout)}`,
          );
        } catch {
          destroy = true;
        }
      }
    }
  } finally {
    execStore.transactions.delete(txId);
    try {
      if (tx.pgClient) tx.pgClient.release(destroy ? true : undefined);
      else if (tx.mysqlConn) {
        if (destroy) tx.mysqlConn.destroy();
        else tx.mysqlConn.release();
      }
    } catch {
      // Ignore release failures after the transaction outcome is known.
    }
  }

  if (failure) throw failure;
}

export async function rollbackTransactionsForConnection(
  connectionId: string,
  sessionId: string,
): Promise<number> {
  let cleaned = 0;
  const entries = Array.from(execStore.transactions.values()).filter(
    (tx) => tx.connectionId === connectionId && tx.sessionId === sessionId,
  );
  for (const tx of entries) {
    try {
      await rollbackManagedTransaction(tx.id, sessionId);
      cleaned++;
    } catch {
      destroyManagedTransaction(tx.id);
      cleaned++;
    }
  }
  return cleaned;
}

export function getManagedTransactionStatus(
  txId: string,
  sessionId: string,
):
  | {
      transactionId: string;
      connectionId: string;
      database: string;
      schema?: string;
      engine: "postgresql" | "mysql" | "mariadb";
      status: "active" | "committed" | "rolled_back";
      createdAt: number;
    }
  | undefined {
  const tx = execStore.transactions.get(txId);
  if (!tx) return undefined;
  if (tx.sessionId !== sessionId) {
    throw new Error("Unauthorized transaction access.");
  }
  return {
    transactionId: tx.id,
    connectionId: tx.connectionId,
    database: tx.database,
    schema: tx.schema,
    engine: tx.engine,
    status: tx.status,
    createdAt: tx.createdAt,
  };
}

export async function rollbackTransactionsForSessionInternal(
  sessionId: string,
): Promise<number> {
  let cleaned = 0;
  const entries = Array.from(execStore.transactions.values()).filter(
    (tx) => tx.sessionId === sessionId,
  );
  for (const tx of entries) {
    try {
      await rollbackManagedTransaction(tx.id, sessionId);
      cleaned++;
    } catch {
      destroyManagedTransaction(tx.id);
      cleaned++;
    }
  }
  return cleaned;
}

export async function cleanupAllManagedState(): Promise<number> {
  let cleaned = 0;
  const entries = Array.from(execStore.transactions.values());
  for (const tx of entries) {
    try {
      await rollbackManagedTransaction(tx.id, tx.sessionId);
      cleaned++;
    } catch {
      destroyManagedTransaction(tx.id);
      cleaned++;
    }
  }
  execStore.activeQueries.clear();
  return cleaned;
}

export function listActiveSessionIdsInExecutionManager(): string[] {
  const ids = new Set<string>();
  for (const tx of execStore.transactions.values()) {
    ids.add(tx.sessionId);
  }
  for (const query of execStore.activeQueries.values()) {
    ids.add(query.sessionId);
  }
  return Array.from(ids);
}

export function getExecutionStats(): {
  activeQueries: number;
  activeTransactions: number;
} {
  return {
    activeQueries: execStore.activeQueries.size,
    activeTransactions: execStore.transactions.size,
  };
}
