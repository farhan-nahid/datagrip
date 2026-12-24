import { Pool as PgPool } from "pg"
import mysql from "mysql2/promise"
import type {
  DatabaseAdapter,
  ServerConnectionConfig,
} from "@/lib/database/adapters/database-adapter"
import { PostgresAdapter } from "@/lib/database/adapters/postgres-adapter"
import { MysqlAdapter } from "@/lib/database/adapters/mysql-adapter"

interface RegisteredConnection {
  config: ServerConnectionConfig
  sessionId: string
}

interface GlobalDbStore {
  configs: Map<string, RegisteredConnection>
  pgPools: Map<string, PgPool>
  mysqlPools: Map<string, mysql.Pool>
}

const globalForDb = globalThis as unknown as { __datagripDbStore?: GlobalDbStore }

const store: GlobalDbStore = globalForDb.__datagripDbStore ?? {
  configs: new Map<string, RegisteredConnection>(),
  pgPools: new Map<string, PgPool>(),
  mysqlPools: new Map<string, mysql.Pool>(),
}

if (!globalForDb.__datagripDbStore) {
  globalForDb.__datagripDbStore = store
}

export function registerConnectionConfig(
  config: ServerConnectionConfig,
  sessionId: string
): void {
  store.configs.set(config.id, { config, sessionId })
}

export function getConnectionConfig(
  id: string,
  sessionId?: string
): ServerConnectionConfig | undefined {
  const entry = store.configs.get(id)
  if (!entry) return undefined
  if (sessionId && entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.")
  }
  return entry.config
}

export async function removeConnectionConfig(
  id: string,
  sessionId?: string
): Promise<void> {
  const entry = store.configs.get(id)
  if (entry && sessionId && entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.")
  }
  store.configs.delete(id)
  await closePoolsForConnection(id)
}

export function getPgPool(config: ServerConnectionConfig, database: string): PgPool {
  const key = `${config.id}::${database}`
  const existing = store.pgPools.get(key)
  if (existing) return existing

  const ssl =
    config.sslMode === "disable"
      ? false
      : { rejectUnauthorized: config.sslMode === "verify-full" || config.sslMode === "verify-ca" }

  const pool = new PgPool({
    host: config.host,
    port: config.port,
    database,
    user: config.username,
    password: config.password,
    ssl,
    max: 6,
    idleTimeoutMillis: 60_000,
    connectionTimeoutMillis: 8_000,
    statement_timeout: 30_000,
  })

  store.pgPools.set(key, pool)
  return pool
}

export function getMysqlPool(config: ServerConnectionConfig, database?: string): mysql.Pool {
  const key = `${config.id}::${database ?? "__root__"}`
  const existing = store.mysqlPools.get(key)
  if (existing) return existing

  const ssl =
    config.sslMode === "disable"
      ? undefined
      : { rejectUnauthorized: config.sslMode === "verify-full" || config.sslMode === "verify-ca" }

  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    database: database || undefined,
    user: config.username,
    password: config.password,
    ssl,
    allowPublicKeyRetrieval: config.sslMode === "disable",
    connectionLimit: 6,
    connectTimeout: 8_000,
  })

  store.mysqlPools.set(key, pool)
  return pool
}

export async function closePoolsForDatabase(
  connectionId: string,
  database: string
): Promise<void> {
  const key = `${connectionId}::${database}`
  const pgPool = store.pgPools.get(key)
  if (pgPool) {
    await pgPool.end().catch(() => {})
    store.pgPools.delete(key)
  }
  const mysqlPool = store.mysqlPools.get(key)
  if (mysqlPool) {
    await mysqlPool.end().catch(() => {})
    store.mysqlPools.delete(key)
  }
}

export async function closePoolsForConnection(connectionId: string): Promise<void> {
  for (const [key, pool] of store.pgPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      await pool.end().catch(() => {})
      store.pgPools.delete(key)
    }
  }
  for (const [key, pool] of store.mysqlPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      await pool.end().catch(() => {})
      store.mysqlPools.delete(key)
    }
  }
}

export function getAdapterForConfig(config: ServerConnectionConfig): DatabaseAdapter {
  if (config.engine === "postgresql") {
    return new PostgresAdapter(config)
  }
  if (config.engine === "mysql" || config.engine === "mariadb") {
    return new MysqlAdapter(config)
  }
  throw new Error(`Backend adapter for engine "${config.engine}" is not configured yet.`)
}
