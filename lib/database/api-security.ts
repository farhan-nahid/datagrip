import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { z } from "zod";
import { assertSupportedDeploymentTopology } from "@/lib/database/deployment";

const SESSION_COOKIE = "datagrip_session";
const SESSION_COOKIE_PATTERN = /^[A-Za-z0-9._-]{16,128}$/;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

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
});

export const connectionActionSchema = z.object({
  action: z.enum(["test", "connect", "disconnect"]),
  config: connectionConfigSchema,
});

export const discoverRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  action: z.enum([
    "databases",
    "schemas",
    "schemaObjects",
    "columns",
    "properties",
    "ddl",
  ]),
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
});

export const queryRequestSchema = z.object({
  connectionId: z.string().min(1).max(128),
  database: z.string().min(1).max(128),
  schema: z.string().max(128).optional(),
  sql: z.string().min(1).max(500_000),
  executionId: z.string().max(128).optional(),
  transactionId: z.string().max(128).optional(),
  timeoutMs: z.number().int().min(500).max(300_000).optional(),
  limit: z.number().int().min(1).max(100_000).optional(),
  offset: z.number().int().min(0).max(1_000_000_000).optional(),
});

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
            }),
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
]);

export function verifyCsrfOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!host || host.length > 255 || /[\s,]/.test(host)) {
    throw new Error("Missing or invalid Host header.");
  }
  if (!origin) {
    throw new Error("Missing Origin header for mutation request.");
  }
  if (origin === "null" || /[\s,]/.test(origin) || origin.length > 2048) {
    throw new Error("Untrusted Origin header.");
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    throw new Error("Invalid Origin header.");
  }
  if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
    throw new Error("Invalid Origin scheme.");
  }
  if (originUrl.username || originUrl.password) {
    throw new Error("Untrusted Origin header.");
  }
  if (originUrl.pathname !== "/" || originUrl.search || originUrl.hash) {
    throw new Error("Untrusted Origin header.");
  }

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  let requestProtocol: string;
  try {
    requestProtocol = forwardedProto
      ? `${forwardedProto}:`
      : new URL(request.url).protocol;
  } catch {
    throw new Error("Invalid request URL.");
  }
  if (requestProtocol !== "http:" && requestProtocol !== "https:") {
    throw new Error("Invalid request protocol.");
  }

  const hostUrl = (() => {
    try {
      return new URL(`${requestProtocol}//${host.trim()}`);
    } catch {
      throw new Error("Invalid Host header.");
    }
  })();

  if (
    originUrl.protocol !== requestProtocol ||
    originUrl.host.toLowerCase() !== hostUrl.host.toLowerCase()
  ) {
    throw new Error("Cross-origin request blocked by CSRF policy.");
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    throw new Error("Cross-site request blocked by CSRF policy.");
  }
}

export function getApiErrorStatus(error: unknown): number {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("Unsupported deployment topology")) return 503;
  if (message.includes("Unauthorized")) return 403;
  if (message.includes("stale") || message.includes("modified by another session"))
    return 409;
  if (message.includes("not active") || message.includes("not found")) return 404;
  return 400;
}

export async function parseJsonWithLimit<T>(request: Request): Promise<T> {
  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const length = Number(contentLength);
    if (!Number.isFinite(length) || length < 0) {
      throw new Error("Invalid Content-Length header.");
    }
    if (length > MAX_BODY_BYTES) {
      throw new Error("Request body exceeds maximum allowed size (2 MB).");
    }
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    throw new Error("Request body exceeds maximum allowed size (2 MB).");
  }
  if (!text.trim()) {
    throw new Error("Request body is required.");
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Invalid JSON request body.");
  }
}

export async function getOrCreateSessionId(): Promise<{
  sessionId: string;
  isNew: boolean;
}> {
  assertSupportedDeploymentTopology();
  const jar = await cookies();
  const existing = jar.get(SESSION_COOKIE)?.value;
  if (existing && SESSION_COOKIE_PATTERN.test(existing)) {
    return { sessionId: existing, isNew: false };
  }
  return { sessionId: crypto.randomUUID(), isNew: true };
}

function isHttpsRequest(request?: Request): boolean {
  if (!request) return process.env.NODE_ENV === "production";
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) return forwardedProto === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function attachSessionCookie(
  res: NextResponse,
  sessionId: string,
  request?: Request,
): NextResponse {
  res.cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    secure: isHttpsRequest(request),
  });
  return res;
}

export function sanitizeDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "Database operation failed";
  return raw
    .replace(/(postgresql|postgres|mysql|mariadb):\/\/[^@\s]+@/gi, "$1://***:***@")
    .replace(/password=[^\s&]+/gi, "password=***");
}
