import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";
import { logger } from "../utils/logger";

export function structuredLoggerMiddleware(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const start = performance.now();
    await next();
    const durationMs = Math.max(1, Math.round(performance.now() - start));
    const requestId = c.get("requestId");
    const status = c.res.status;
    const meta = {
      requestId,
      method: c.req.method,
      path: c.req.path,
      status,
      durationMs,
    };

    if (status >= 500) {
      logger.error("HTTP request failed", meta);
    } else if (status >= 400) {
      logger.warn("HTTP request client error", meta);
    } else {
      logger.info("HTTP request completed", meta);
    }
  };
}
