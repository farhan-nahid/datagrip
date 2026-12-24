import { NextResponse } from "next/server";
import type { ServerConnectionConfig } from "@/lib/database/adapters/database-adapter";
import {
  attachSessionCookie,
  connectionActionSchema,
  getApiErrorStatus,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  verifyCsrfOrigin,
} from "@/lib/database/api-security";
import { resolveAndValidateHost } from "@/lib/database/host-policy";
import {
  closePoolsForConnection,
  getAdapterForConfig,
  getConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
} from "@/lib/database/connection-manager";
import { rollbackTransactionsForConnection } from "@/lib/database/execution-manager";
import { resolveAndValidateHost } from "@/lib/database/host-policy";

function resolveConfigWithUrl(cfg: ServerConnectionConfig): ServerConnectionConfig {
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

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId, isNew } = await getOrCreateSessionId();
    const raw = await parseJsonWithLimit(request);
    const body = connectionActionSchema.parse(raw);

    if (body.action === "disconnect") {
      await rollbackTransactionsForConnection(body.config.id, sessionId).catch(() => {});
      await removeConnectionConfig(body.config.id, sessionId);
      const res = NextResponse.json({ ok: true });
      return isNew ? attachSessionCookie(res, sessionId) : res;
    }

    const existing = getConnectionConfig(body.config.id, sessionId);
    const merged: ServerConnectionConfig = resolveConfigWithUrl({
      ...body.config,
      password:
        body.config.password !== undefined && body.config.password !== ""
          ? body.config.password
          : existing?.password,
    });

    const resolved = await resolveAndValidateHost(merged.host);
    merged.resolvedAddress = resolved.pinnedAddress;
    merged.resolvedFamily = resolved.pinnedFamily;

    // Test requests use an isolated pool so editing/testing a live connection
    // never disturbs the registered server-side connection.
    const testId =
      body.action === "test" ? `test-${crypto.randomUUID()}` : body.config.id;
    const testConfig: ServerConnectionConfig = { ...merged, id: testId };

    // A reconnect/edit may change host, credentials, or TLS options. Close any
    // existing pool for this connection id so the new configuration is tested
    // and used instead of a stale pool.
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
      const res = NextResponse.json({
        ok: true,
        version: testRes.version,
        latencyMs: testRes.latencyMs,
      });
      return isNew ? attachSessionCookie(res, sessionId) : res;
    }

    registerConnectionConfig(merged, sessionId);

    const res = NextResponse.json({
      ok: true,
      version: testRes.version,
      latencyMs: testRes.latencyMs,
      initialDatabase: {
        name: merged.database,
        owner: merged.username,
        encoding: merged.engine === "postgresql" ? "UTF8" : "utf8mb4",
        allowConnect: true,
        isTemplate: false,
      },
    });
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    verifyCsrfOrigin(request);
    const { sessionId } = await getOrCreateSessionId();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      throw new Error("Connection id is required.");
    }
    await rollbackTransactionsForConnection(id, sessionId).catch(() => {});
    await removeConnectionConfig(id, sessionId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: getApiErrorStatus(error) },
    );
  }
}
