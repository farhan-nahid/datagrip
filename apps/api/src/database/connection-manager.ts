import net from "node:net";
import { HTTPException } from "hono/http-exception";
import mysql from "mysql2/promise";
import { Pool as PgPool, types as pgTypes } from "pg";
import type {
  DatabaseAdapter,
  ServerConnectionConfig,
} from "./adapters/database-adapter";
import { MysqlAdapter } from "./adapters/mysql/mysql-adapter";
import { PostgresAdapter } from "./adapters/postgres/postgres-adapter";
import { resolveAndValidateHost, validateHostPolicy, validatePort } from "./host-policy";

export const DEFAULT_MAX_POOLS_PER_PROCESS = 100;
export const DEFAULT_MAX_CONNECTIONS_PER_SESSION = 25;
const POOL_SHUTDOWN_TIMEOUT_MS = 5_000;

function parsePositiveLimitEnv(rawValue: string | undefined, fallback: number): number {
  const trimmed = rawValue?.trim();
  if (trimmed && /^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      return parsed;
    }
  }
  return fallback;
}

export function getMaxPoolsPerProcess(): number {
  return parsePositiveLimitEnv(
    process.env.DATAGRIP_MAX_POOLS_PER_PROCESS,
    DEFAULT_MAX_POOLS_PER_PROCESS,
  );
}

export function getMaxConnectionsPerSession(): number {
  return parsePositiveLimitEnv(
    process.env.DATAGRIP_MAX_CONNECTIONS_PER_SESSION,
    DEFAULT_MAX_CONNECTIONS_PER_SESSION,
  );
}

function normalizeHostString(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
}

function assertConfigHostPolicy(config: ServerConnectionConfig): void {
  validatePort(config.port);
  validateHostPolicy(config.host);

  const normalizedHost = normalizeHostString(config.host);
  const hostIpFamily = net.isIP(normalizedHost);

  if (hostIpFamily === 0) {
    // Hostname-based configurations MUST have a pre-resolved, validated IP address
    // pinned via prepareValidatedConnectionConfig() / resolveAndValidateHost().
    if (!config.resolvedAddress?.trim()) {
      throw new Error(
        `Database host "${config.host}" must be resolved and pinned via prepareValidatedConnectionConfig() before creating a connection.`,
      );
    }
    const normalizedResolved = normalizeHostString(config.resolvedAddress);
    if (net.isIP(normalizedResolved) === 0) {
      throw new Error(
        `Pinned resolvedAddress "${config.resolvedAddress}" for host "${config.host}" is not a valid IP address.`,
      );
    }
    validateHostPolicy(normalizedResolved);
  } else if (config.resolvedAddress !== undefined) {
    const normalizedResolved = normalizeHostString(config.resolvedAddress);
    if (net.isIP(normalizedResolved) === 0) {
      throw new Error(
        `Pinned resolvedAddress "${config.resolvedAddress}" is not a valid IP address.`,
      );
    }
    validateHostPolicy(normalizedResolved);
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
    resolvedFamily: resolved.pinnedFamily,
  };
}

interface RegisteredConnection {
  config: ServerConnectionConfig;
  sessionId: string;
  registeredAt: number;
  lastUsedAt: number;
}

interface DbStoreMetrics {
  poolCreations: number;
  poolLimitRejections: number;
  connectionLimitRejections: number;
}

interface GlobalDbStore {
  configs: Map<string, RegisteredConnection>;
  pgPools: Map<string, PgPool>;
  mysqlPools: Map<string, mysql.Pool>;
  creatingPools?: Set<string>;
  metrics?: DbStoreMetrics;
}

const globalForDb = globalThis as unknown as { __datagripApiDbStore?: GlobalDbStore };

const store: GlobalDbStore = globalForDb.__datagripApiDbStore ?? {
  configs: new Map<string, RegisteredConnection>(),
  pgPools: new Map<string, PgPool>(),
  mysqlPools: new Map<string, mysql.Pool>(),
  creatingPools: new Set<string>(),
  metrics: {
    poolCreations: 0,
    poolLimitRejections: 0,
    connectionLimitRejections: 0,
  },
};

if (!store.creatingPools) {
  store.creatingPools = new Set<string>();
}
if (!store.metrics) {
  store.metrics = {
    poolCreations: 0,
    poolLimitRejections: 0,
    connectionLimitRejections: 0,
  };
}

if (!globalForDb.__datagripApiDbStore) {
  globalForDb.__datagripApiDbStore = store;
}

function assertValidSessionId(sessionId: string): string {
  const trimmed = sessionId?.trim();
  if (!trimmed) {
    throw new Error("Unauthorized: active session is required.");
  }
  return trimmed;
}

export function registerConnectionConfig(
  config: ServerConnectionConfig,
  sessionId: string,
): void {
  const ownerSessionId = assertValidSessionId(sessionId);
  assertConfigHostPolicy(config);
  const existing = store.configs.get(config.id);
  if (existing && existing.sessionId !== ownerSessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.");
  }
  if (!existing) {
    const maxPerSession = getMaxConnectionsPerSession();
    let sessionCount = 0;
    for (const entry of store.configs.values()) {
      if (entry.sessionId === ownerSessionId) {
        sessionCount += 1;
      }
    }
    if (sessionCount >= maxPerSession) {
      store.metrics!.connectionLimitRejections += 1;
      throw new HTTPException(429, {
        message: `Maximum registered database connections per session (${maxPerSession}) reached.`,
      });
    }
  }
  const now = Date.now();
  store.configs.set(config.id, {
    config,
    sessionId: ownerSessionId,
    registeredAt: existing?.registeredAt ?? now,
    lastUsedAt: now,
  });
}

export function getConnectionConfig(
  id: string,
  sessionId: string,
): ServerConnectionConfig | undefined {
  const ownerSessionId = assertValidSessionId(sessionId);
  const entry = store.configs.get(id);
  if (!entry) return undefined;
  if (entry.sessionId !== ownerSessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.");
  }
  entry.lastUsedAt = Date.now();
  return entry.config;
}

export function listConnectionsForSession(sessionId: string): ServerConnectionConfig[] {
  const ownerSessionId = assertValidSessionId(sessionId);
  const results: ServerConnectionConfig[] = [];
  for (const entry of store.configs.values()) {
    if (entry.sessionId === ownerSessionId) {
      results.push(entry.config);
    }
  }
  return results;
}

export async function removeConnectionConfig(
  id: string,
  sessionId: string,
): Promise<void> {
  const ownerSessionId = assertValidSessionId(sessionId);
  const entry = store.configs.get(id);
  if (entry && entry.sessionId !== ownerSessionId) {
    throw new Error("Unauthorized: connection does not belong to the active session.");
  }
  store.configs.delete(id);
  await closePoolsForConnection(id);
}

/**
 * Internal administrative operation for session expiration/revocation cleanup.
 * Never expose directly to user-supplied session identifiers.
 */
export async function removeConnectionsForSessionInternal(
  sessionId: string,
): Promise<string[]> {
  const removedIds: string[] = [];
  for (const [id, entry] of store.configs.entries()) {
    if (entry.sessionId === sessionId) {
      store.configs.delete(id);
      removedIds.push(id);
    }
  }
  await Promise.all(removedIds.map((id) => closePoolsForConnection(id)));
  return removedIds;
}

export function listActiveSessionIdsInConnectionManager(): string[] {
  const ids = new Set<string>();
  for (const entry of store.configs.values()) {
    ids.add(entry.sessionId);
  }
  return Array.from(ids);
}

export async function removeExpiredConnectionsInternal(
  maxIdleMs: number,
  now: number = Date.now(),
): Promise<string[]> {
  const expiredIds: string[] = [];
  for (const [id, entry] of store.configs.entries()) {
    if (now - entry.lastUsedAt >= maxIdleMs) {
      store.configs.delete(id);
      expiredIds.push(id);
    }
  }
  await Promise.all(expiredIds.map((id) => closePoolsForConnection(id)));
  return expiredIds;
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

  const creatingKey = `pg::${key}`;
  if (store.creatingPools!.has(creatingKey)) {
    throw new HTTPException(503, {
      message: "Database pool initialization is already in progress.",
    });
  }

  const maxPools = getMaxPoolsPerProcess();
  if (store.pgPools.size + store.mysqlPools.size >= maxPools) {
    store.metrics!.poolLimitRejections += 1;
    throw new HTTPException(503, {
      message: `Maximum database pool limit (${maxPools}) reached for this API process.`,
    });
  }

  store.creatingPools!.add(creatingKey);
  try {
    const defaults = getPoolConfigDefaults();
    const normalizedHost = normalizeHostString(config.host);
    const hostIsIp = net.isIP(normalizedHost) !== 0;
    const host = config.resolvedAddress
      ? normalizeHostString(config.resolvedAddress)
      : normalizedHost;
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
    store.metrics!.poolCreations += 1;
    return pool;
  } catch (error) {
    store.pgPools.delete(key);
    throw error;
  } finally {
    store.creatingPools!.delete(creatingKey);
  }
}

export function getMysqlPool(
  config: ServerConnectionConfig,
  database?: string,
): mysql.Pool {
  assertConfigHostPolicy(config);
  const key = `${config.id}::${database ?? "__root__"}`;
  const existing = store.mysqlPools.get(key);
  if (existing) return existing;

  const creatingKey = `mysql::${key}`;
  if (store.creatingPools!.has(creatingKey)) {
    throw new HTTPException(503, {
      message: "Database pool initialization is already in progress.",
    });
  }

  const maxPools = getMaxPoolsPerProcess();
  if (store.pgPools.size + store.mysqlPools.size >= maxPools) {
    store.metrics!.poolLimitRejections += 1;
    throw new HTTPException(503, {
      message: `Maximum database pool limit (${maxPools}) reached for this API process.`,
    });
  }

  store.creatingPools!.add(creatingKey);
  try {
    const defaults = getPoolConfigDefaults();
    const normalizedHost = normalizeHostString(config.host);
    const hostIsIp = net.isIP(normalizedHost) !== 0;
    const host = config.resolvedAddress
      ? normalizeHostString(config.resolvedAddress)
      : normalizedHost;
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
    store.metrics!.poolCreations += 1;
    return pool;
  } catch (error) {
    store.mysqlPools.delete(key);
    throw error;
  } finally {
    store.creatingPools!.delete(creatingKey);
  }
}

async function endPoolsDeterministically(
  pools: Array<{ end(): Promise<unknown> }>,
  timeoutMs: number = POOL_SHUTDOWN_TIMEOUT_MS,
): Promise<void> {
  if (pools.length === 0) return;
  await Promise.allSettled(
    pools.map((pool) =>
      Promise.race([
        pool.end().catch(() => {}),
        new Promise<void>((resolve) => {
          const t = setTimeout(resolve, timeoutMs);
          if (typeof t.unref === "function") t.unref();
        }),
      ]),
    ),
  );
}

export async function closePoolsForDatabase(
  connectionId: string,
  database: string,
): Promise<void> {
  const key = `${connectionId}::${database}`;
  const detached: Array<{ end(): Promise<unknown> }> = [];
  const pgPool = store.pgPools.get(key);
  if (pgPool) {
    store.pgPools.delete(key);
    detached.push(pgPool);
  }
  const mysqlPool = store.mysqlPools.get(key);
  if (mysqlPool) {
    store.mysqlPools.delete(key);
    detached.push(mysqlPool);
  }
  await endPoolsDeterministically(detached);
}

export async function closePoolsForConnection(connectionId: string): Promise<void> {
  const detached: Array<{ end(): Promise<unknown> }> = [];
  for (const [key, pool] of store.pgPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      store.pgPools.delete(key);
      detached.push(pool);
    }
  }
  for (const [key, pool] of store.mysqlPools.entries()) {
    if (key.startsWith(`${connectionId}::`)) {
      store.mysqlPools.delete(key);
      detached.push(pool);
    }
  }
  await endPoolsDeterministically(detached);
}

export async function closeAllPools(): Promise<void> {
  const detached: Array<{ end(): Promise<unknown> }> = [
    ...store.pgPools.values(),
    ...store.mysqlPools.values(),
  ];
  store.pgPools.clear();
  store.mysqlPools.clear();
  store.configs.clear();
  await endPoolsDeterministically(detached);
}

export function getPoolStats(): {
  registeredConnections: number;
  pgPools: number;
  mysqlPools: number;
  totalPools: number;
  maxPoolsPerProcess: number;
  maxConnectionsPerSession: number;
  poolCreations: number;
  poolLimitRejections: number;
  connectionLimitRejections: number;
} {
  return {
    registeredConnections: store.configs.size,
    pgPools: store.pgPools.size,
    mysqlPools: store.mysqlPools.size,
    totalPools: store.pgPools.size + store.mysqlPools.size,
    maxPoolsPerProcess: getMaxPoolsPerProcess(),
    maxConnectionsPerSession: getMaxConnectionsPerSession(),
    poolCreations: store.metrics!.poolCreations,
    poolLimitRejections: store.metrics!.poolLimitRejections,
    connectionLimitRejections: store.metrics!.connectionLimitRejections,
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
