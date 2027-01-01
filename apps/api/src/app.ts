import { Hono } from "hono";
import { corsMiddleware } from "./middleware/cors.middleware";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { structuredLoggerMiddleware } from "./middleware/logger.middleware";
import { requestIdMiddleware } from "./middleware/request-id.middleware";
import {
  bodySizeLimitMiddleware,
  csrfProtectionMiddleware,
  securityHeadersMiddleware,
} from "./middleware/security.middleware";
import { createAuthRoutes } from "./routes/auth.routes";
import { createConnectionsRoutes } from "./routes/connections.routes";
import { createDiscoverRoutes } from "./routes/discover.routes";
import { createGridEditRoutes } from "./routes/grid-edit.routes";
import { createHealthRoutes } from "./routes/health.routes";
import { createObjectsRoutes } from "./routes/objects.routes";
import { createQueryRoutes } from "./routes/query.routes";
import { createTransactionRoutes } from "./routes/transaction.routes";
import type { AppEnv } from "./types";

export interface CreateAppOptions {
  corsOrigins?: string[];
}

export function createApp(options: CreateAppOptions = {}): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use("*", requestIdMiddleware());
  app.use("*", structuredLoggerMiddleware());
  app.use("*", securityHeadersMiddleware());
  app.use("*", corsMiddleware(options.corsOrigins));
  app.use("*", bodySizeLimitMiddleware());

  app.route("/health", createHealthRoutes());

  app.use("/api/*", csrfProtectionMiddleware(options.corsOrigins));
  app.route("/api/auth", createAuthRoutes());
  app.route("/api/db/connections", createConnectionsRoutes());
  app.route("/api/db/discover", createDiscoverRoutes());
  app.route("/api/db/query", createQueryRoutes());
  app.route("/api/db/transaction", createTransactionRoutes());
  app.route("/api/db/objects", createObjectsRoutes());
  app.route("/api/db/grid-edit", createGridEditRoutes());

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}

export const app = createApp();
