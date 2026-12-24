import { NextResponse } from "next/server"
import {
  attachSessionCookie,
  connectionActionSchema,
  getOrCreateSessionId,
  parseJsonWithLimit,
  sanitizeDbError,
  validateHostPolicy,
  verifyCsrfOrigin,
} from "@/lib/database/api-security"
import {
  getAdapterForConfig,
  getConnectionConfig,
  registerConnectionConfig,
  removeConnectionConfig,
} from "@/lib/database/connection-manager"
import type { ServerConnectionConfig } from "@/lib/database/adapters/database-adapter"

function resolveConfigWithUrl(cfg: ServerConnectionConfig): ServerConnectionConfig {
  if (!cfg.connectionUrl || !cfg.connectionUrl.trim()) {
    return cfg
  }
  const url = new URL(cfg.connectionUrl.trim())
  const protocol = url.protocol.replace(":", "").toLowerCase()
  const engine =
    protocol === "postgres" || protocol === "postgresql"
      ? "postgresql"
      : protocol === "mysql"
        ? "mysql"
        : protocol === "mariadb"
          ? "mariadb"
          : cfg.engine

  return {
    ...cfg,
    engine,
    host: cfg.host || url.hostname || "localhost",
    port: cfg.port || (url.port ? Number(url.port) : engine === "postgresql" ? 5432 : 3306),
    database: cfg.database || url.pathname.replace(/^\//, "") || "postgres",
    username: cfg.username || decodeURIComponent(url.username || ""),
    password:
      cfg.password !== undefined && cfg.password !== ""
        ? cfg.password
        : url.password
          ? decodeURIComponent(url.password)
          : cfg.password,
  }
}

export async function POST(request: Request) {
  try {
    verifyCsrfOrigin(request)
    const { sessionId, isNew } = await getOrCreateSessionId()
    const raw = await parseJsonWithLimit(request)
    const body = connectionActionSchema.parse(raw)

    if (body.action === "disconnect") {
      await removeConnectionConfig(body.config.id, sessionId)
      const res = NextResponse.json({ ok: true })
      return isNew ? attachSessionCookie(res, sessionId) : res
    }

    const existing = getConnectionConfig(body.config.id, sessionId)
    const merged: ServerConnectionConfig = resolveConfigWithUrl({
      ...body.config,
      password:
        body.config.password !== undefined && body.config.password !== ""
          ? body.config.password
          : existing?.password,
    })

    validateHostPolicy(merged.host)

    const adapter = getAdapterForConfig(merged)
    const testRes = await adapter.testConnection()

    if (body.action === "test") {
      const res = NextResponse.json({
        ok: true,
        version: testRes.version,
        latencyMs: testRes.latencyMs,
      })
      return isNew ? attachSessionCookie(res, sessionId) : res
    }

    registerConnectionConfig(merged, sessionId)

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
    })
    return isNew ? attachSessionCookie(res, sessionId) : res
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: 400 }
    )
  }
}

export async function DELETE(request: Request) {
  try {
    verifyCsrfOrigin(request)
    const { sessionId } = await getOrCreateSessionId()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")
    if (id) {
      await removeConnectionConfig(id, sessionId)
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: sanitizeDbError(error) },
      { status: 403 }
    )
  }
}
