import type { PoolClient } from "pg"
import type { PoolConnection } from "mysql2/promise"
import {
  quotePgIdent,
  type BackendQueryResult,
  type ServerConnectionConfig,
} from "@/lib/database/adapters/database-adapter"
import { getMysqlPool, getPgPool } from "@/lib/database/connection-manager"
import type { CellValue, RowRecord } from "@/types/database"

interface ActiveQueryEntry {
  executionId: string
  sessionId: string
  connectionId: string
  database: string
  engine: "postgresql" | "mysql" | "mariadb"
  backendPid?: number
  mysqlThreadId?: number
  cancelled: boolean
  config: ServerConnectionConfig
}

export interface ManagedTransaction {
  id: string
  sessionId: string
  connectionId: string
  database: string
  schema?: string
  engine: "postgresql" | "mysql" | "mariadb"
  status: "active" | "committed" | "rolled_back"
  createdAt: number
  pgClient?: PoolClient
  mysqlConn?: PoolConnection
  cleanupTimer: ReturnType<typeof setTimeout>
}

interface GlobalExecutionStore {
  activeQueries: Map<string, ActiveQueryEntry>
  transactions: Map<string, ManagedTransaction>
}

const globalForExec = globalThis as unknown as { __datagripExecStore?: GlobalExecutionStore }
const execStore: GlobalExecutionStore = globalForExec.__datagripExecStore ?? {
  activeQueries: new Map(),
  transactions: new Map(),
}
if (!globalForExec.__datagripExecStore) {
  globalForExec.__datagripExecStore = execStore
}

function toCellValue(val: unknown): CellValue {
  if (val === null || val === undefined) return null
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") return val
  if (val instanceof Date) return val.toISOString()
  return JSON.stringify(val)
}

export async function executeManagedQuery(params: {
  config: ServerConnectionConfig
  sessionId: string
  database: string
  schema?: string
  sql: string
  executionId?: string
  transactionId?: string
  timeoutMs?: number
}): Promise<BackendQueryResult & { cancelled?: boolean }> {
  const { config, sessionId, database, schema, sql, executionId, transactionId, timeoutMs } =
    params

  // If running inside an active pinned transaction
  if (transactionId) {
    const tx = execStore.transactions.get(transactionId)
    if (!tx || tx.sessionId !== sessionId || tx.connectionId !== config.id) {
      throw new Error("Transaction is not active or unauthorized.")
    }
    return runOnPinnedTransaction(tx, sql, timeoutMs)
  }

  const execId = executionId || `exec-${Date.now()}`

  if (config.engine === "postgresql") {
    const pool = getPgPool(config, database || config.database || "postgres")
    const client = await pool.connect()
    const start = performance.now()
    try {
      const pidRes = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")
      const pid = pidRes.rows[0]?.pid

      const entry: ActiveQueryEntry = {
        executionId: execId,
        sessionId,
        connectionId: config.id,
        database,
        engine: "postgresql",
        backendPid: pid,
        cancelled: false,
        config,
      }
      execStore.activeQueries.set(execId, entry)

      if (timeoutMs && timeoutMs >= 500) {
        await client.query(`SET LOCAL statement_timeout = ${Math.floor(timeoutMs)};`).catch(() => {})
        await client.query(`SET statement_timeout = ${Math.floor(timeoutMs)};`).catch(() => {})
      }
      if (schema) {
        await client.query(`SET search_path TO ${quotePgIdent(schema)}, public;`)
      }

      const res = await client.query(sql)
      const executionTimeMs = Math.max(1, Math.round(performance.now() - start))

      const columns = (res.fields ?? []).map((f) => ({
        name: f.name,
        dataType: String(f.dataTypeID),
      }))
      const rows: RowRecord[] = (res.rows ?? []).map((row) => {
        const mapped: RowRecord = {}
        for (const [k, v] of Object.entries(row)) {
          mapped[k] = toCellValue(v)
        }
        return mapped
      })

      return {
        columns,
        rows,
        rowCount: rows.length,
        affectedRows: res.rowCount ?? undefined,
        executionTimeMs,
        statusMessage:
          rows.length === 0 && res.command
            ? `${res.command} completed (${res.rowCount ?? 0} rows affected)`
            : undefined,
      }
    } catch (err) {
      const entry = execStore.activeQueries.get(execId)
      if (entry?.cancelled) {
        throw new Error("Query cancelled by user.")
      }
      throw err
    } finally {
      execStore.activeQueries.delete(execId)
      client.release()
    }
  }

  if (config.engine === "mysql" || config.engine === "mariadb") {
    const pool = getMysqlPool(config, database)
    const conn = await pool.getConnection()
    const start = performance.now()
    try {
      const entry: ActiveQueryEntry = {
        executionId: execId,
        sessionId,
        connectionId: config.id,
        database,
        engine: config.engine,
        mysqlThreadId: conn.threadId ?? undefined,
        cancelled: false,
        config,
      }
      execStore.activeQueries.set(execId, entry)

      if (timeoutMs && timeoutMs >= 500 && config.engine === "mysql") {
        await conn.query(`SET SESSION max_execution_time = ${Math.floor(timeoutMs)}`).catch(() => {})
      }

      const [rawRows, fields] = await conn.query(sql)
      const executionTimeMs = Math.max(1, Math.round(performance.now() - start))

      if (Array.isArray(rawRows)) {
        const cols = (fields ?? []).map((f) => ({
          name: f.name,
          dataType: "mysql",
        }))
        const rows: RowRecord[] = (rawRows as Record<string, unknown>[]).map((row) => {
          const mapped: RowRecord = {}
          for (const [k, v] of Object.entries(row)) {
            mapped[k] = toCellValue(v)
          }
          return mapped
        })
        return { columns: cols, rows, rowCount: rows.length, executionTimeMs }
      }

      const okPacket = rawRows as { affectedRows?: number }
      return {
        columns: [{ name: "status", dataType: "text" }],
        rows: [{ status: `OK (${okPacket.affectedRows ?? 0} rows affected)` }],
        rowCount: 1,
        affectedRows: okPacket.affectedRows,
        executionTimeMs,
      }
    } catch (err) {
      const entry = execStore.activeQueries.get(execId)
      if (entry?.cancelled) {
        throw new Error("Query cancelled by user.")
      }
      throw err
    } finally {
      execStore.activeQueries.delete(execId)
      conn.release()
    }
  }

  throw new Error(`Unsupported engine "${config.engine}"`)
}

export async function cancelActiveQuery(
  executionId: string,
  sessionId: string
): Promise<{ ok: boolean; message: string }> {
  const entry = execStore.activeQueries.get(executionId)
  if (!entry) {
    return { ok: false, message: "Query already completed or not found." }
  }
  if (entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: cannot cancel another session's query.")
  }

  entry.cancelled = true

  if (entry.engine === "postgresql" && entry.backendPid) {
    const pool = getPgPool(entry.config, entry.database)
    await pool.query("SELECT pg_cancel_backend($1)", [entry.backendPid])
    return { ok: true, message: `Cancelled PostgreSQL backend PID ${entry.backendPid}` }
  }

  if ((entry.engine === "mysql" || entry.engine === "mariadb") && entry.mysqlThreadId) {
    const pool = getMysqlPool(entry.config, entry.database)
    await pool.query("KILL QUERY ?", [entry.mysqlThreadId])
    return { ok: true, message: `Cancelled MySQL thread ${entry.mysqlThreadId}` }
  }

  return { ok: false, message: "Backend process ID unavailable for cancellation." }
}

async function runOnPinnedTransaction(
  tx: ManagedTransaction,
  sql: string,
  timeoutMs?: number
): Promise<BackendQueryResult> {
  const start = performance.now()
  if (tx.engine === "postgresql" && tx.pgClient) {
    if (timeoutMs && timeoutMs >= 500) {
      await tx.pgClient.query(`SET LOCAL statement_timeout = ${Math.floor(timeoutMs)};`).catch(() => {})
    }
    const res = await tx.pgClient.query(sql)
    const executionTimeMs = Math.max(1, Math.round(performance.now() - start))
    const columns = (res.fields ?? []).map((f) => ({
      name: f.name,
      dataType: String(f.dataTypeID),
    }))
    const rows: RowRecord[] = (res.rows ?? []).map((row) => {
      const mapped: RowRecord = {}
      for (const [k, v] of Object.entries(row)) {
        mapped[k] = toCellValue(v)
      }
      return mapped
    })
    return {
      columns,
      rows,
      rowCount: rows.length,
      affectedRows: res.rowCount ?? undefined,
      executionTimeMs,
      statusMessage:
        rows.length === 0 && res.command
          ? `${res.command} (tx active, ${res.rowCount ?? 0} rows affected)`
          : undefined,
    }
  }

  if ((tx.engine === "mysql" || tx.engine === "mariadb") && tx.mysqlConn) {
    const [rawRows, fields] = await tx.mysqlConn.query(sql)
    const executionTimeMs = Math.max(1, Math.round(performance.now() - start))
    if (Array.isArray(rawRows)) {
      const cols = (fields ?? []).map((f) => ({ name: f.name, dataType: "mysql" }))
      const rows: RowRecord[] = (rawRows as Record<string, unknown>[]).map((row) => {
        const mapped: RowRecord = {}
        for (const [k, v] of Object.entries(row)) mapped[k] = toCellValue(v)
        return mapped
      })
      return { columns: cols, rows, rowCount: rows.length, executionTimeMs }
    }
    const okPacket = rawRows as { affectedRows?: number }
    return {
      columns: [{ name: "status", dataType: "text" }],
      rows: [{ status: `OK (tx active, ${okPacket.affectedRows ?? 0} rows affected)` }],
      rowCount: 1,
      affectedRows: okPacket.affectedRows,
      executionTimeMs,
    }
  }

  throw new Error("Transaction client is not available.")
}

export async function beginManagedTransaction(params: {
  config: ServerConnectionConfig
  sessionId: string
  database: string
  schema?: string
}): Promise<{ transactionId: string; createdAt: number }> {
  const { config, sessionId, database, schema } = params
  const txId = `tx-${crypto.randomUUID()}`

  if (config.engine === "postgresql") {
    const pool = getPgPool(config, database || config.database || "postgres")
    const client = await pool.connect()
    try {
      if (schema) {
        await client.query(`SET search_path TO ${quotePgIdent(schema)}, public;`)
      }
      await client.query("BEGIN;")
    } catch (err) {
      client.release()
      throw err
    }

    const cleanupTimer = setTimeout(() => {
      void rollbackManagedTransaction(txId, sessionId).catch(() => {})
    }, 10 * 60 * 1000)

    execStore.transactions.set(txId, {
      id: txId,
      sessionId,
      connectionId: config.id,
      database,
      schema,
      engine: "postgresql",
      status: "active",
      createdAt: Date.now(),
      pgClient: client,
      cleanupTimer,
    })
    return { transactionId: txId, createdAt: Date.now() }
  }

  if (config.engine === "mysql" || config.engine === "mariadb") {
    const pool = getMysqlPool(config, database)
    const conn = await pool.getConnection()
    try {
      await conn.beginTransaction()
    } catch (err) {
      conn.release()
      throw err
    }

    const cleanupTimer = setTimeout(() => {
      void rollbackManagedTransaction(txId, sessionId).catch(() => {})
    }, 10 * 60 * 1000)

    execStore.transactions.set(txId, {
      id: txId,
      sessionId,
      connectionId: config.id,
      database,
      schema,
      engine: config.engine,
      status: "active",
      createdAt: Date.now(),
      mysqlConn: conn,
      cleanupTimer,
    })
    return { transactionId: txId, createdAt: Date.now() }
  }

  throw new Error(`Transactions not supported for "${config.engine}"`)
}

export async function commitManagedTransaction(
  txId: string,
  sessionId: string
): Promise<void> {
  const tx = execStore.transactions.get(txId)
  if (!tx) throw new Error("No active transaction found.")
  if (tx.sessionId !== sessionId) throw new Error("Unauthorized transaction access.")

  clearTimeout(tx.cleanupTimer)
  try {
    if (tx.pgClient) {
      await tx.pgClient.query("COMMIT;")
      tx.pgClient.release()
    } else if (tx.mysqlConn) {
      await tx.mysqlConn.commit()
      tx.mysqlConn.release()
    }
    tx.status = "committed"
  } finally {
    execStore.transactions.delete(txId)
  }
}

export async function rollbackManagedTransaction(
  txId: string,
  sessionId: string
): Promise<void> {
  const tx = execStore.transactions.get(txId)
  if (!tx) throw new Error("No active transaction found.")
  if (tx.sessionId !== sessionId) throw new Error("Unauthorized transaction access.")

  clearTimeout(tx.cleanupTimer)
  try {
    if (tx.pgClient) {
      await tx.pgClient.query("ROLLBACK;")
      tx.pgClient.release()
    } else if (tx.mysqlConn) {
      await tx.mysqlConn.rollback()
      tx.mysqlConn.release()
    }
    tx.status = "rolled_back"
  } finally {
    execStore.transactions.delete(txId)
  }
}
