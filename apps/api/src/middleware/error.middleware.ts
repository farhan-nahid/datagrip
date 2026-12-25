import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import type { AppEnv } from "../types";
import { sanitizeDbError } from "../utils/error-sanitizer";
import { logger } from "../utils/logger";

export function resolveErrorStatus(error: unknown): ContentfulStatusCode {
  if (error instanceof HTTPException) {
    return error.status;
  }
  if (error instanceof ZodError) {
    return 400;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("Unsupported deployment topology")) return 503;
  if (message.includes("Unauthorized")) return 403;
  if (
    message.includes("metadata endpoints are blocked") ||
    message.includes("network addresses are blocked") ||
    message.includes("CSRF")
  ) {
    return 403;
  }
  if (message.includes("stale") || message.includes("modified by another session")) {
    return 409;
  }
  if (
    message.includes("not active") ||
    message.includes("not found") ||
    message.includes("No active transaction found")
  ) {
    return 404;
  }
  if (
    message.includes("Invalid ") ||
    message.includes("is required") ||
    message.includes("Unable to resolve") ||
    message.includes("must be resolved") ||
    message.includes("not configured yet") ||
    message.includes("Cannot drop") ||
    message.includes("no primary key") ||
    message.includes("Operation ") ||
    message.includes("cancelled") ||
    message.includes("timeout")
  ) {
    return 400;
  }
  const dbErr = error as { code?: unknown; sqlState?: unknown; errno?: unknown } | null;
  if (
    dbErr &&
    (typeof dbErr.sqlState === "string" ||
      typeof dbErr.errno === "number" ||
      (typeof dbErr.code === "string" &&
        (/^[0-9A-Z]{5}$/.test(dbErr.code) || dbErr.code.startsWith("ER_"))))
  ) {
    return 400;
  }
  return 500;
}

export function errorHandler(error: Error, c: Context<AppEnv>): Response {
  const status = resolveErrorStatus(error);
  const requestId = c.get("requestId");
  const safeMessage =
    error instanceof ZodError
      ? error.issues.map((issue) => issue.message).join("; ") || "Validation failed"
      : sanitizeDbError(error);

  logger.error("Unhandled API error", {
    requestId,
    method: c.req.method,
    path: c.req.path,
    status,
    error: safeMessage,
  });

  return c.json(
    {
      ok: false,
      error: safeMessage,
      requestId,
    },
    status,
  );
}

export function notFoundHandler(c: Context<AppEnv>): Response {
  const requestId = c.get("requestId");
  return c.json(
    {
      ok: false,
      error: `Route not found: ${c.req.method} ${c.req.path}`,
      requestId,
    },
    404,
  );
}
