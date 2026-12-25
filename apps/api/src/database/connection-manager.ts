import mysql from "mysql2/promise";
import { Pool as PgPool, types as pgTypes } from "pg";
import type {
  DatabaseAdapter,
  ServerConnectionConfig,
} from "./adapters/database-adapter";
import { MysqlAdapter } from "./adapters/mysql/mysql-adapter";
import { PostgresAdapter } from "./adapters/postgres/postgres-adapter";
import { resolveAndValidateHost, validateHostPolicy, validatePort } from "./host-policy";
import {
  resolveAndValidateHost,
  validateHostPolicy,
  validatePort,
} from "./host-policy";

function assertConfigHostPolicy(config: ServerConnectionConfig): void {
  validatePort(config.port);
  validateHostPolicy(config.host);
  if (config.resolvedAddress !== undefined) {
    validateHostPolicy(config.resolvedAddress);
  }
}

export async function prepareValidatedConnectionConfig(
  config: ServerConnectionConfig,
  lookup?: Parameters<typeof resolveAndValidateHost>[1],
): Promise<ServerConnectionConfig> {
  validatePort(config.port);
  const resolved = await resolveAndValidateHost(config.host, lookup);
  return {
    ...config,
    host: resolved.host,
    resolvedAddress: resolved.pinnedAddress,
  };
}

interface RegisteredConnection {
  config: ServerConnectionConfig;
  sessionId: string;
}

interface GlobalDbStore {
  configs: Map<string, RegisteredConnection>;
  pgPools: Map<string, PgPool>;
  mysqlPools: Map<string, mysql.Pool>;
}

const globalForDb = globalThis as unknown as { __datagripApiDbStore?: GlobalDbStore };

const store: GlobalDbStore = globalForDb.__datagripApiDbStore ?? {
  configs: new Map<string, RegisteredConnection>(),
  pgPools: new Map<string, PgPool>(),
  mysqlPools: new Map<string, mysql.Pool>(),
};

if (!globalForDb.__datagripApiDbStore) {
  globalForDb.__datagripApiDbStore = store;
}

export function registerConnectionConfig(
  config: ServerConnectionConfig,
  sessionId: string,
): void {
  assertConfigHostPolicy(config);
  store.configs.set(config.id, { config, sessionId });
}

export function getConnectionConfig(
  id: string,
  sessionId?: string,
): ServerConnectionConfig | undefined {
  const entry = store.configs.get(id);
  if (!entry) return undefined;
  if (sessionId && entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.");
  }
  return entry.config;
}

export async function removeConnectionConfig(
  id: string,
  sessionId?: string,
): Promise<void> {
  const entry = store.configs.get(id);
  if (entry && sessionId && entry.sessionId !== sessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.");
  }
  store.configs.delete(id);
  await closePoolsForConnection(id);
}

export interface PoolConfigDefaults {
  isServerless: boolean;
  maxConnections: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  statementTimeoutMs: number;
  allowExitOnIdle: boolean;
}

export function getPoolConfigDefaults(): PoolConfigDefaults {
  const isServerless =
    process.env.VERCEL === "1" || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const rawMax = process.env.DATAGRIP_POOL_MAX?.trim();
  const parsedMax = rawMax && /^\d+$/.test(rawMax) ? Number(rawMax) : Number.NaN;
  const defaultMax = isServerless ? 2 : 5;
  const maxConnections =
    Number.isSafeInteger(parsedMax) && parsedMax >= 1
      ? Math.min(parsedMax, 10)
      : defaultMax;

  return {
    isServerless,
    maxConnections,
    idleTimeoutMillis: isServerless ? 15_000 : 60_000,
    connectionTimeoutMillis: 8_000,
    statementTimeoutMs: 30_000,
    allowExitOnIdle: isServerless,
  };
}

export function getPgPool(config: ServerConnectionConfig, database: string): PgPool {
  assertConfigHostPolicy(config);
  const key = `${config.id}::${database}`;
  const existing = store.pgPools.get(key);
  if (existing) return existing;

  const defaults = getPoolConfigDefaults();
  const host = config.resolvedAddress ?? config.host;
  const hostIsIp = /^[0-9a-f:.]+$/i.test(config.host) || config.host.startsWith("[");
  const ssl =
    config.sslMode === "disable"
      ? false
      : {
          rejectUnauthorized:
            config.sslMode === "verify-full" || config.sslMode === "verify-ca",
          ...(!hostIsIp ? { servername: config.host } : {}),
        };

  const pool = new PgPool({
    host,
    port: config.port,
    database,
    user: config.username,
    password: config.password,
    ssl,
    max: defaults.maxConnections,
    idleTimeoutMillis: defaults.idleTimeoutMillis,
    connectionTimeoutMillis: defaults.connectionTimeoutMillis,
    statement_timeout: defaults.statementTimeoutMs,
    allowExitOnIdle: defaults.allowExitOnIdle,
    options: "-c timezone=UTC",
    // Return date/timestamp values as stored by PostgreSQL instead of letting
    // node-postgres coerce them through the process-local timezone.
    types: {
      getTypeParser(oid: number, format?: "text" | "binary") {
        if (oid === 1082 || oid === 1114 || oid === 1184) {
          return (value: string) => value;
        }
        return pgTypes.getTypeParser(oid, format);
      },
    },
  });

  store.pgPools.set(key, pool);
  return pool;
}

export function getMysqlPool(
  config: ServerConnectionConfig,
  database?: string,
): mysql.Pool {
  assertConfigHostPolicy(config);
  const key = `${config.id}::${database ?? "__root__"}`;
  const existing = store.mysqlPools.get(key);
  if (existing) return existing;

  const defaults = getPoolConfigDefaults();
  const host = config.resolvedAddress ?? config.host;
  const hostIsIp = /^[0-9a-f:.]+$/i.test(config.host) || config.host.startsWith("[");
  const ssl =
    config.sslMode === "disable"
      ? undefined
      : {
          rejectUnauthorized:
            config.sslMode === "verify-full" || config.sslMode === "verify-ca",
          ...(!hostIsIp ? { servername: config.host } : {}),
        };

  const pool = mysql.createPool({
    host,
    port: config.port,
    database: database || undefined,
    user: config.username,
    password: config.password,
    ssl,
    allowPublicKeyRetrieval: config.sslMode === "disable",
    connectionLimit: defaults.maxConnections,
    maxIdle: defaults.maxConnections,
    idleTimeout: defaults.idleTimeoutMillis,
    connectTimeout: defaults.connectionTimeoutMillis,
    supportBigNumbers: true,
    bigNumberStrings: true,
    timezone: "Z",
    dateStrings: true,
    jsonStrings: true,
  });
  pool.pool.on("connection", (connection) => {
    connection.query("SET time_zone = '+00:00'");
  });

  store.mysqlPools.set(key, pool);
  return pool;
}

export async function closePoolsForDatabase(
  connectionId: string,
  database: string,
): Promise<void> {
  const key = `${connectionId}::${database}`;
  const pgPool = store.pgPools.get(key);
  if (pgPool) {
    await pgPool.end().catch(() => {});
    store.pgPools.delete(key);
  }
  const mysqlPool = store.mysqlPools.get(key);
  if (mysqlPool) {
    await mysqlPool.end().catch(() => {});
    store.mysqlPools.delete(key);
  }
}

export async function closePoolsForConnection(connectionId: string): Promise<void> {
  for (const [key, pool] of store.pgPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      await pool.end().catch(() => {});
      store.pgPools.delete(key);
    }
  }
  for (const [key, pool] of store.mysqlPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      await pool.end().catch(() => {});
      store.mysqlPools.delete(key);
    }
  }
}

export async function closeAllPools(): Promise<void> {
  for (const [key, pool] of store.pgPools.entries()) {
    await pool.end().catch(() => {});
    store.pgPools.delete(key);
  }
  for (const [key, pool] of store.mysqlPools.entries()) {
    await pool.end().catch(() => {});
    store.mysqlPools.delete(key);
  }
  store.configs.clear();
}

export function getPoolStats(): {
  registeredConnections: number;
  pgPools: number;
  mysqlPools: number;
} {
  return {
    registeredConnections: store.configs.size,
    pgPools: store.pgPools.size,
    mysqlPools: store.mysqlPools.size,
  };
}

export function getAdapterForConfig(config: ServerConnectionConfig): DatabaseAdapter {
  assertConfigHostPolicy(config);
  if (config.engine === "postgresql") {
    return new PostgresAdapter(config);
  }
  if (config.engine === "mysql" || config.engine === "mariadb") {
    return new MysqlAdapter(config);
  }
  throw new Error(`Backend adapter for engine "${config.engine}" is not configured yet.`);
}
