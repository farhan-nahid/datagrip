import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { z } from "zod"

const SESSION_COOKIE = "datagrip_session"
const MAX_BODY_BYTES = 2 * 1024 * 1024 // 2 MB

const BLOCKED_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "metadata.google.internal",
  "100.100.100.200",
])

export const connectionConfigSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  engine: z.enum(["postgresql", "mysql", "mariadb", "sqlite", "mssql", "mongodb"]),
  host: z.string().min(1).max(255),
  port: z.number().int().min(0).max(65535),
  database: z.string().min(1).max(128),
  username: z.string().min(1).max(128),
  password: z.string().max(512).optional(),
  sslMode: z.enum(["disable", "require", "verify-ca", "verify-full"]),
  connectionUrl: z.string().max(1024).optional(),
})

export const connectionActionSchema = z.object({
  action: z.enum(["test", "connect", "disconnect"]),
  config: connectionConfigSchema,
})

export const discoverRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  action: z.enum(["databases", "schemas", "schemaObjects", "columns", "properties", "ddl"]),
  database: z.string().max(128).optional(),
  schema: z.string().max(128).optional(),
  table: z.string().max(128).optional(),
  includeTemplates: z.boolean().optional(),
  object: z
    .object({
      type: z.enum([
        "datasource",
        "database",
        "schema",
        "table",
        "view",
        "function",
        "procedure",
        "sequence",
        "type",
        "column",
      ]),
      database: z.string().max(128).optional(),
      schema: z.string().max(128).optional(),
      table: z.string().max(128).optional(),
      name: z.string().min(1).max(128),
    })
    .optional(),
})

export const queryRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  database: z.string().min(1).max(128),
  schema: z.string().max(128).optional(),
  sql: z.string().min(1).max(500_000),
  executionId: z.string().max(128).optional(),
  transactionId: z.string().max(128).optional(),
  timeoutMs: z.number().int().min(500).max(300_000).optional(),
})

export const objectsRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("create"),
    input: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("database"), name: z.string().min(1).max(128) }),
      z.object({
        kind: z.literal("schema"),
        database: z.string().min(1).max(128),
        name: z.string().min(1).max(128),
      }),
      z.object({
        kind: z.literal("table"),
        database: z.string().min(1).max(128),
        schema: z.string().min(1).max(128),
        name: z.string().min(1).max(128),
        columns: z
          .array(
            z.object({
              name: z.string().min(1).max(128),
              type: z.string().min(1).max(128),
              nullable: z.boolean(),
              primaryKey: z.boolean().optional(),
            })
          )
          .optional(),
      }),
    ]),
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("rename"),
    input: z.object({
      kind: z.enum(["database", "schema", "table", "column"]),
      database: z.string().min(1).max(128),
      schema: z.string().max(128).optional(),
      table: z.string().max(128).optional(),
      oldName: z.string().min(1).max(128),
      newName: z.string().min(1).max(128),
    }),
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("drop"),
    input: z.object({
      kind: z.enum(["database", "schema", "table", "view", "column"]),
      database: z.string().min(1).max(128),
      schema: z.string().max(128).optional(),
      table: z.string().max(128).optional(),
      name: z.string().min(1).max(128),
      cascade: z.boolean().optional(),
    }),
  }),
  z.object({
    connectionId: z.string().min(1).max(128),
    operation: z.literal("truncate"),
    database: z.string().min(1).max(128),
    schema: z.string().min(1).max(128),
    table: z.string().min(1).max(128),
  }),
])

export function validateHostPolicy(host: string): void {
  const normalized = host.trim().toLowerCase()
  if (BLOCKED_METADATA_HOSTS.has(normalized)) {
    throw new Error("Connections to cloud metadata endpoints are blocked.")
  }

  const allowAny = process.env.ALLOW_ANY_DB_HOST === "true"
  if (allowAny) return

  const envAllowed = (process.env.ALLOWED_DB_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)

  const localAllowed = new Set(["localhost", "127.0.0.1", "::1", ...envAllowed])
  if (!localAllowed.has(normalized) && process.env.NODE_ENV === "production") {
    throw new Error(
      `Host "${host}" is not in ALLOWED_DB_HOSTS. Set ALLOWED_DB_HOSTS or ALLOW_ANY_DB_HOST=true to permit remote hosts.`
    )
  }
}

export function verifyCsrfOrigin(request: Request): void {
  const origin = request.headers.get("origin")
  const host = request.headers.get("host")
  if (origin && host) {
    try {
      const originHost = new URL(origin).host
      if (originHost !== host) {
        throw new Error("Cross-origin request blocked by CSRF policy.")
      }
    } catch {
      throw new Error("Invalid Origin header.")
    }
  }
}

export async function parseJsonWithLimit<T>(request: Request): Promise<T> {
  const contentLength = request.headers.get("content-length")
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    throw new Error("Request body exceeds maximum allowed size (2 MB).")
  }
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) {
    throw new Error("Request body exceeds maximum allowed size (2 MB).")
  }
  return JSON.parse(text) as T
}

export async function getOrCreateSessionId(): Promise<{
  sessionId: string
  isNew: boolean
}> {
  const jar = await cookies()
  const existing = jar.get(SESSION_COOKIE)?.value
  if (existing && existing.length >= 16) {
    return { sessionId: existing, isNew: false }
  }
  return { sessionId: crypto.randomUUID(), isNew: true }
}

export function attachSessionCookie(res: NextResponse, sessionId: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  })
  return res
}

export function sanitizeDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Database operation failed"
  return raw
    .replace(/(postgresql|postgres|mysql|mariadb):\/\/[^@\s]+@/gi, "$1://***:***@")
    .replace(/password=[^\s&]+/gi, "password=***")
}
