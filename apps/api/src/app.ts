import { Hono } from "hono";
import { corsMiddleware } from "./middleware/cors.middleware";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { structuredLoggerMiddleware } from "./middleware/logger.middleware";
import { requestIdMiddleware } from "./middleware/request-id.middleware";
import { createHealthRoutes } from "./routes/health.routes";
import type { AppEnv } from "./types";

export interface CreateAppOptions {
  corsOrigins?: string[];
}

export function createApp(options: CreateAppOptions = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", requestIdMiddleware());
  app.use("*", structuredLoggerMiddleware());
  app.use("*", corsMiddleware(options.corsOrigins));

  app.route("/health", createHealthRoutes());

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}

export const app = createApp();
