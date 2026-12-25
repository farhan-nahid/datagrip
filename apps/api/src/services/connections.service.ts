import type {
  ConnectionActionRequest,
  ConnectionConfigInput,
  ServerConnectionConfig,
} from "@datagrip/contracts";
import { HTTPException } from "hono/http-exception";
import {
  closePoolsForConnection,
  getAdapterForConfig,
  getConnectionConfig,
  listConnectionsForSession,
  prepareValidatedConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
  rollbackTransactionsForConnection,
} from "../database";

export interface SanitizedConnectionView {
  id: string;
  name: string;
  engine: ServerConnectionConfig["engine"];
  host: string;
  port: number;
  database: string;
  username: string;
  sslMode: ServerConnectionConfig["sslMode"];
}

export function sanitizeConnectionConfig(
  config: ServerConnectionConfig,
): SanitizedConnectionView {
  return {
    id: config.id,
    name: config.name,
    engine: config.engine,
    host: config.host,
    port: config.port,
    database: config.database,
    username: config.username,
    sslMode: config.sslMode,
  };
}

export function resolveConfigWithUrl(cfg: ConnectionConfigInput): ServerConnectionConfig {
  if (!cfg.connectionUrl?.trim()) {
    return cfg;
  }
  const url = new URL(cfg.connectionUrl.trim());
  const protocol = url.protocol.replace(":", "").toLowerCase();
  const engine =
    protocol === "postgres" || protocol === "postgresql"
      ? "postgresql"
      : protocol === "mysql"
        ? "mysql"
        : protocol === "mariadb"
          ? "mariadb"
          : cfg.engine;

  return {
    ...cfg,
    engine,
    host: cfg.host || url.hostname || "localhost",
    port:
      cfg.port || (url.port ? Number(url.port) : engine === "postgresql" ? 5432 : 3306),
    database: cfg.database || url.pathname.replace(/^\//, "") || "postgres",
    username: cfg.username || decodeURIComponent(url.username || ""),
    password:
      cfg.password !== undefined && cfg.password !== ""
        ? cfg.password
        : url.password
          ? decodeURIComponent(url.password)
          : cfg.password,
  };
}

export function listSessionConnections(sessionId: string): SanitizedConnectionView[] {
  return listConnectionsForSession(sessionId).map(sanitizeConnectionConfig);
}

export function getSessionConnection(
  id: string,
  sessionId: string,
): SanitizedConnectionView {
  const config = getConnectionConfig(id, sessionId);
  if (!config) {
    throw new HTTPException(404, {
      message: "Connection is not active on server. Please reconnect.",
    });
  }
  return sanitizeConnectionConfig(config);
}

export async function handleConnectionAction(
  body: ConnectionActionRequest,
  sessionId: string,
) {
  if (body.action === "disconnect") {
    await rollbackTransactionsForConnection(body.config.id, sessionId).catch(() => {});
    await removeConnectionConfig(body.config.id, sessionId);
    return { ok: true as const };
  }

  const existing = getConnectionConfig(body.config.id, sessionId);
  const merged = resolveConfigWithUrl({
    ...body.config,
    password:
      body.config.password !== undefined && body.config.password !== ""
        ? body.config.password
        : existing?.password,
  });

  const validatedConfig = await prepareValidatedConnectionConfig(merged);

  // Test requests use an isolated pool so editing/testing a live connection
  // never disturbs the registered server-side connection.
  const testId = body.action === "test" ? `test-${crypto.randomUUID()}` : body.config.id;
  const testConfig: ServerConnectionConfig = { ...validatedConfig, id: testId };

  if (body.action !== "test" && existing) {
    await closePoolsForConnection(body.config.id);
  }

  const adapter = getAdapterForConfig(testConfig);
  let testRes: Awaited<ReturnType<typeof adapter.testConnection>>;
  try {
    testRes = await adapter.testConnection();
  } catch (error) {
    await closePoolsForConnection(testId).catch(() => {});
    throw error;
  }

  if (body.action === "test") {
    await closePoolsForConnection(testId).catch(() => {});
    return {
      ok: true as const,
      version: testRes.version,
      latencyMs: testRes.latencyMs,
    };
  }

  registerConnectionConfig(validatedConfig, sessionId);

  return {
    ok: true as const,
    version: testRes.version,
    latencyMs: testRes.latencyMs,
    initialDatabase: {
      name: validatedConfig.database,
      owner: validatedConfig.username,
      encoding: validatedConfig.engine === "postgresql" ? "UTF8" : "utf8mb4",
      allowConnect: true,
      isTemplate: false,
    },
  };
}

export async function updateSessionConnection(
  id: string,
  input: ConnectionConfigInput,
  sessionId: string,
) {
  if (input.id !== id) {
    throw new HTTPException(400, {
      message: "Connection id in path does not match payload.",
    });
  }
  const existing = getConnectionConfig(id, sessionId);
  if (!existing) {
    throw new HTTPException(404, {
      message: "Connection is not active on server. Please reconnect.",
    });
  }
  return handleConnectionAction({ action: "connect", config: input }, sessionId);
}

export async function deleteSessionConnection(
  id: string,
  sessionId: string,
): Promise<{ ok: true }> {
  await rollbackTransactionsForConnection(id, sessionId).catch(() => {});
  await removeConnectionConfig(id, sessionId);
  return { ok: true };
}
