import type { MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { getEnv, parseAndValidateCorsOrigin } from "../config/env";
import type { AppEnv } from "../types";

export function corsMiddleware(allowedOrigins?: string[]): MiddlewareHandler<AppEnv> {
  const origins = allowedOrigins ?? getEnv().corsOrigins;
  const allowedSet = new Set(
    origins
      .map((origin) => parseAndValidateCorsOrigin(origin))
      .filter((origin): origin is string => origin !== null),
  );

  return cors({
    origin: (origin) => {
      if (!origin) return "";
      const normalized = parseAndValidateCorsOrigin(origin);
      if (!normalized) return "";
      return allowedSet.has(normalized) ? origin : "";
    },
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Request-Id", "X-CSRF-Token"],
    exposeHeaders: ["X-Request-Id"],
    credentials: true,
    maxAge: 600,
  });
}
