import { createApp } from "./app";
import { assertSupportedDeploymentTopology } from "./config/deployment";
import { getEnv } from "./config/env";
import { cleanupAllManagedState, closeAllPools } from "./database";
import { closeRedisClient } from "./services/redis.service";
import {
  createSessionCleanupCoordinator,
  type SessionCleanupCoordinator,
  setActiveSessionCleanupCoordinator,
} from "./services/session-cleanup.service";
import { logger } from "./utils/logger";

export interface RunningApiServer {
  server: ReturnType<typeof Bun.serve>;
  shutdown: (signal?: string) => Promise<void>;
}

export function startServer(): RunningApiServer {
  const env = getEnv();
  assertSupportedDeploymentTopology(
    env.DATAGRIP_DEPLOYMENT_MODE,
    env.REDIS_URL,
    env.NODE_ENV,
  );

  const app = createApp({ corsOrigins: env.corsOrigins });

  let sessionCleanupCoordinator: SessionCleanupCoordinator | null = null;
  if (env.REDIS_URL) {
    sessionCleanupCoordinator = createSessionCleanupCoordinator({
      redisUrl: env.REDIS_URL,
    });
    setActiveSessionCleanupCoordinator(sessionCleanupCoordinator);
    void sessionCleanupCoordinator.start();
  }

  const server = Bun.serve({
    hostname: env.HOST,
    port: env.PORT,
    fetch(req, srv) {
      const peer = srv.requestIP(req);
      return app.fetch(req, { remoteAddress: peer?.address ?? undefined });
    },
  });

  logger.info("DataGrip API server started", {
    host: env.HOST,
    port: server.port,
    deploymentMode: env.DATAGRIP_DEPLOYMENT_MODE,
    nodeEnv: env.NODE_ENV,
  });

  let shuttingDown = false;
  const shutdown = async (signal = "SIGTERM"): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Shutting down DataGrip API server", { signal });
    try {
      server.stop();
      await sessionCleanupCoordinator?.stop();
      setActiveSessionCleanupCoordinator(null);
      const cleanedTransactions = await cleanupAllManagedState();
      await closeAllPools();
      await closeRedisClient();
      logger.info("DataGrip API server shutdown complete", {
        cleanedTransactions,
      });
    } catch (error) {
      logger.error("Error during API server shutdown", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleSignal = (signal: string) => {
    void shutdown(signal).finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", () => handleSignal("SIGINT"));
  process.once("SIGTERM", () => handleSignal("SIGTERM"));

  return { server, shutdown };
}

if (import.meta.main) {
  startServer();
}
